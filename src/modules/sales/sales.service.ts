import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import type { CancelSaleDto } from './dto/cancel-sale.dto.js';
import type { CreateSaleDto } from './dto/create-sale.dto.js';
import type { ListSalesQueryDto } from './dto/list-sales-query.dto.js';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async listPaymentMethods() {
    return this.prisma.paymentMethod.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }

  async create(actor: AuthenticatedUser, dto: CreateSaleDto) {
    const companyId = this.requireCompanyId(actor);
    const branchId = this.resolveSaleBranchId(actor, dto.branchId);

    return this.prisma.$transaction(async (tx) => {
      await this.inventoryService.ensureActiveBranch(tx, companyId, branchId);

      const company = await tx.company.findUniqueOrThrow({
        where: { id: companyId },
        select: {
          taxRegime: true,
          pricesIncludeTax: true,
          maxTradeInsPerSale: true,
        },
      });

      const customerId = await this.resolveCustomerId(tx, companyId, dto.customerId);

      // 1. Preparar partidas vendidas
      const seenProducts = new Set<number>();
      const preparedItems: {
        productId: number;
        trackingMode: 'SERIAL' | 'QUANTITY';
        quantity: number;
        unitPrice: number;
        unitCost: number;
        taxRate: number;
        lineGross: number;
        manualDiscount: number;
        netBeforeTradeIn: number;
        unitIds: number[];
      }[] = [];

      for (const item of dto.items) {
        if (seenProducts.has(item.productId)) {
          throw new BadRequestException(`Producto duplicado en la venta: ${item.productId}`);
        }
        seenProducts.add(item.productId);

        const product = await this.inventoryService.ensureActiveProduct(
          tx,
          companyId,
          item.productId,
        );

        const manualDiscount = round2(item.discount ?? 0);
        if (manualDiscount > 0 && actor.companyRole === 'EMPLOYEE') {
          throw new ForbiddenException('Solo el OWNER puede aplicar descuentos manuales');
        }

        const unitIds = item.unitIds ?? [];
        if (product.trackingMode === 'SERIAL') {
          if (!Number.isInteger(item.quantity) || unitIds.length !== item.quantity) {
            throw new BadRequestException(
              `El producto SERIAL "${product.name}" requiere escanear exactamente ${item.quantity} unidades QR`,
            );
          }
        }

        const unitPrice = Number(product.salePrice);
        const unitCost = Number(product.costPrice);
        const taxRate = Number(product.taxRate);
        const lineGross = round2(item.quantity * unitPrice);

        if (manualDiscount > lineGross) {
          throw new BadRequestException(
            `El descuento no puede superar el importe de "${product.name}"`,
          );
        }

        preparedItems.push({
          productId: product.id,
          trackingMode: product.trackingMode,
          quantity: item.quantity,
          unitPrice,
          unitCost,
          taxRate,
          lineGross,
          manualDiscount,
          netBeforeTradeIn: round2(lineGross - manualDiscount),
          unitIds,
        });
      }

      // 2. Validar artículos usados a cuenta (trade-ins)
      const tradeInEntries = dto.tradeIns ?? [];
      const totalTradeInQty = tradeInEntries.reduce((sum, t) => sum + (t.quantity ?? 1), 0);
      if (totalTradeInQty > company.maxTradeInsPerSale) {
        throw new BadRequestException(
          `Se excede el máximo de artículos usados por venta (${company.maxTradeInsPerSale})`,
        );
      }

      const preparedTradeIns: {
        productId: number;
        trackingMode: 'SERIAL' | 'QUANTITY';
        quantity: number;
        unitValue: number;
        notes?: string;
      }[] = [];
      let tradeInTotal = 0;

      for (const entry of tradeInEntries) {
        const qty = entry.quantity ?? 1;
        const product = await this.inventoryService.ensureActiveProduct(
          tx,
          companyId,
          entry.productId,
        );
        if (product.condition !== 'USED' || product.tradeInValue === null) {
          throw new BadRequestException(
            `El producto "${product.name}" no está habilitado para recibirse a cuenta`,
          );
        }
        const unitValue = Number(product.tradeInValue);
        tradeInTotal = round2(tradeInTotal + round2(qty * unitValue));
        preparedTradeIns.push({
          productId: product.id,
          trackingMode: product.trackingMode,
          quantity: qty,
          unitValue,
          notes: entry.notes?.trim(),
        });
      }

      // 3. Prorratear descuento de usados y calcular impuestos
      const totalNetBeforeTradeIn = round2(
        preparedItems.reduce((sum, i) => sum + i.netBeforeTradeIn, 0),
      );
      if (tradeInTotal > totalNetBeforeTradeIn) {
        throw new BadRequestException(
          'El crédito de artículos usados no puede superar el monto de la venta',
        );
      }

      const allocatedTradeIn = this.prorateTradeInDiscount(preparedItems, tradeInTotal);

      let subtotal = 0;
      let discount = 0;
      let tax = 0;
      let total = 0;

      const saleItemsData = preparedItems.map((item, idx) => {
        const lineDiscount = round2(item.manualDiscount + allocatedTradeIn[idx]);
        const lineNet = round2(item.lineGross - lineDiscount);

        let taxableAmount: number;
        let taxAmount: number;
        let lineSubtotal: number;

        if (company.taxRegime === 'SMALL_TAXPAYER' || item.taxRate === 0) {
          taxAmount = 0;
          taxableAmount = lineNet;
          lineSubtotal = lineNet;
        } else if (company.pricesIncludeTax) {
          taxableAmount = round2(lineNet / (1 + item.taxRate));
          taxAmount = round2(lineNet - taxableAmount);
          lineSubtotal = lineNet;
        } else {
          taxableAmount = lineNet;
          taxAmount = round2(lineNet * item.taxRate);
          lineSubtotal = round2(taxableAmount + taxAmount);
        }

        subtotal = round2(subtotal + item.lineGross);
        discount = round2(discount + lineDiscount);
        tax = round2(tax + taxAmount);
        total = round2(total + lineSubtotal);

        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCost: item.unitCost,
          discount: lineDiscount,
          taxRate: item.taxRate,
          taxableAmount,
          taxAmount,
          subtotal: lineSubtotal,
        };
      });

      // 4. Validar pagos
      const paymentsSum = round2(dto.payments.reduce((sum, p) => sum + p.amount, 0));
      if (Math.abs(paymentsSum - total) > 0.01) {
        throw new BadRequestException(
          `La suma de pagos (${paymentsSum}) no coincide con el total de la venta (${total})`,
        );
      }

      const methodIds = [...new Set(dto.payments.map((p) => p.paymentMethodId))];
      if (methodIds.length > 0) {
        const activeMethods = await tx.paymentMethod.findMany({
          where: { id: { in: methodIds }, isActive: true },
          select: { id: true },
        });
        if (activeMethods.length !== methodIds.length) {
          throw new BadRequestException('Uno o más métodos de pago no son válidos');
        }
      }

      // 5. Crear cabecera de venta con folio atómico
      const folio = await this.inventoryService.nextFolio(tx, companyId, 'SALE');

      const sale = await tx.sale.create({
        data: {
          companyId,
          folio,
          customerId,
          branchId,
          userId: actor.userId,
          status: 'COMPLETED',
          taxRegime: company.taxRegime,
          subtotal,
          discount,
          tradeInTotal,
          tax,
          total,
          notes: dto.notes?.trim(),
          payments: {
            create: dto.payments.map((p) => ({
              paymentMethodId: p.paymentMethodId,
              amount: p.amount,
              reference: p.reference?.trim(),
            })),
          },
        },
      });

      // 6. Guardar partidas y descontar stock + unidades SERIAL
      for (let i = 0; i < preparedItems.length; i++) {
        const item = preparedItems[i];
        const createdItem = await tx.saleItem.create({
          data: {
            saleId: sale.id,
            ...saleItemsData[i],
          },
        });

        if (item.trackingMode === 'SERIAL') {
          const units = await tx.inventoryUnit.findMany({
            where: {
              companyId,
              id: { in: item.unitIds },
              productId: item.productId,
              branchId,
              status: 'IN_STOCK',
            },
          });
          if (units.length !== item.unitIds.length) {
            throw new BadRequestException(
              'Una o más unidades QR no están disponibles en esta sucursal',
            );
          }

          for (const unit of units) {
            await tx.inventoryUnit.update({
              where: { id: unit.id },
              data: { status: 'SOLD', soldAt: new Date() },
            });
            await tx.saleItemUnit.create({
              data: {
                companyId,
                saleItemId: createdItem.id,
                unitId: unit.id,
              },
            });
            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: item.productId,
              branchId,
              userId: actor.userId,
              type: 'SALE_OUT',
              quantityDelta: -1,
              unitId: unit.id,
              unitCost: Number(unit.unitCost),
              referenceType: 'SALE',
              referenceId: sale.id,
              notes: `Venta ${folio}`,
            });
          }
        } else {
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: item.productId,
            branchId,
            userId: actor.userId,
            type: 'SALE_OUT',
            quantityDelta: -item.quantity,
            unitCost: item.unitCost,
            referenceType: 'SALE',
            referenceId: sale.id,
            notes: `Venta ${folio}`,
          });
        }
      }

      // 7. Ingresar artículos usados recibidos a cuenta y generar sus QR
      const generatedTradeInCodes: { productId: number; codes: string[] }[] = [];

      for (const tradeIn of preparedTradeIns) {
        if (tradeIn.trackingMode === 'SERIAL') {
          const units = await this.inventoryService.createSerialUnits(tx, {
            companyId,
            productId: tradeIn.productId,
            branchId,
            quantity: tradeIn.quantity,
            status: 'IN_STOCK',
            origin: 'TRADE_IN',
            unitCost: tradeIn.unitValue,
            createdById: actor.userId,
          });

          for (const unit of units) {
            const record = await tx.saleTradeIn.create({
              data: {
                companyId,
                saleId: sale.id,
                productId: tradeIn.productId,
                unitId: unit.id,
                quantity: 1,
                unitValue: tradeIn.unitValue,
                totalValue: tradeIn.unitValue,
                notes: tradeIn.notes,
              },
            });
            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: tradeIn.productId,
              branchId,
              userId: actor.userId,
              type: 'TRADE_IN_IN',
              quantityDelta: 1,
              unitId: unit.id,
              unitCost: tradeIn.unitValue,
              referenceType: 'SALE_TRADE_IN',
              referenceId: record.id,
              notes: `Usado recibido en venta ${folio}`,
            });
          }

          generatedTradeInCodes.push({
            productId: tradeIn.productId,
            codes: units.map((u) => u.code),
          });
        } else {
          const record = await tx.saleTradeIn.create({
            data: {
              companyId,
              saleId: sale.id,
              productId: tradeIn.productId,
              quantity: tradeIn.quantity,
              unitValue: tradeIn.unitValue,
              totalValue: round2(tradeIn.quantity * tradeIn.unitValue),
              notes: tradeIn.notes,
            },
          });
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: tradeIn.productId,
            branchId,
            userId: actor.userId,
            type: 'TRADE_IN_IN',
            quantityDelta: tradeIn.quantity,
            unitCost: tradeIn.unitValue,
            referenceType: 'SALE_TRADE_IN',
            referenceId: record.id,
            notes: `Usado recibido en venta ${folio}`,
          });
        }
      }

      return { sale, generatedTradeInCodes };
    });
  }

  async list(actor: AuthenticatedUser, query: ListSalesQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.SaleWhereInput = {
      companyId,
      ...(actor.companyRole === 'EMPLOYEE'
        ? { branchId: actor.branchId ?? -1, userId: actor.userId }
        : {
            ...(query.branchId ? { branchId: query.branchId } : {}),
          }),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true, nit: true } },
          branch: { select: { id: true, code: true, name: true } },
          user: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, saleId: number) {
    const companyId = this.requireCompanyId(actor);
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, companyId },
      include: {
        customer: { select: { id: true, name: true, nit: true } },
        branch: { select: { id: true, code: true, name: true } },
        user: { select: { id: true, fullName: true } },
        items: {
          include: {
            product: { select: { id: true, sku: true, name: true } },
            units: { include: { unit: { select: { id: true, code: true } } } },
          },
        },
        tradeIns: {
          include: {
            product: { select: { id: true, sku: true, name: true } },
            unit: { select: { id: true, code: true, status: true } },
          },
        },
        payments: {
          include: { paymentMethod: { select: { id: true, code: true, name: true } } },
        },
      },
    });

    if (!sale) {
      throw new NotFoundException('Venta no encontrada');
    }

    if (actor.companyRole === 'EMPLOYEE' && sale.userId !== actor.userId) {
      throw new ForbiddenException('Solo puedes consultar tus propias ventas');
    }

    return sale;
  }

  async cancel(actor: AuthenticatedUser, saleId: number, dto: CancelSaleDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({
        where: { id: saleId, companyId },
        include: {
          items: {
            include: {
              product: { select: { trackingMode: true } },
              units: { include: { unit: true } },
            },
          },
          tradeIns: {
            include: { unit: true },
          },
        },
      });
      if (!sale) {
        throw new NotFoundException('Venta no encontrada');
      }
      if (sale.status === 'CANCELLED') {
        throw new BadRequestException('La venta ya fue cancelada');
      }

      // Validar que los usados recibidos sigan disponibles en la sucursal
      for (const tradeIn of sale.tradeIns) {
        if (tradeIn.unit) {
          if (tradeIn.unit.status !== 'IN_STOCK' || tradeIn.unit.branchId !== sale.branchId) {
            throw new BadRequestException(
              `No se puede cancelar: el artículo usado "${tradeIn.unit.code}" ya fue vendido o trasladado`,
            );
          }
        }
      }

      // Revertir artículos vendidos
      for (const item of sale.items) {
        if (item.product.trackingMode === 'SERIAL') {
          for (const soldUnit of item.units) {
            await tx.inventoryUnit.update({
              where: { id: soldUnit.unitId },
              data: { status: 'IN_STOCK', soldAt: null },
            });
            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: item.productId,
              branchId: sale.branchId,
              userId: actor.userId,
              type: 'SALE_CANCEL_IN',
              quantityDelta: 1,
              unitId: soldUnit.unitId,
              unitCost: Number(soldUnit.unit.unitCost),
              referenceType: 'SALE',
              referenceId: sale.id,
              notes: `Cancelación venta ${sale.folio}: ${dto.reason.trim()}`,
            });
          }
        } else {
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: item.productId,
            branchId: sale.branchId,
            userId: actor.userId,
            type: 'SALE_CANCEL_IN',
            quantityDelta: Number(item.quantity),
            unitCost: Number(item.unitCost),
            referenceType: 'SALE',
            referenceId: sale.id,
            notes: `Cancelación venta ${sale.folio}: ${dto.reason.trim()}`,
          });
        }
      }

      // Dar de baja los usados que habían ingresado con esta venta
      for (const tradeIn of sale.tradeIns) {
        if (tradeIn.unit) {
          await tx.inventoryUnit.update({
            where: { id: tradeIn.unit.id },
            data: { status: 'WRITTEN_OFF' },
          });
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: tradeIn.productId,
            branchId: sale.branchId,
            userId: actor.userId,
            type: 'TRADE_IN_CANCEL_OUT',
            quantityDelta: -1,
            unitId: tradeIn.unit.id,
            unitCost: Number(tradeIn.unitValue),
            referenceType: 'SALE_TRADE_IN',
            referenceId: tradeIn.id,
            notes: `Reversión usado por cancelación ${sale.folio}`,
          });
        } else {
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: tradeIn.productId,
            branchId: sale.branchId,
            userId: actor.userId,
            type: 'TRADE_IN_CANCEL_OUT',
            quantityDelta: -Number(tradeIn.quantity),
            unitCost: Number(tradeIn.unitValue),
            referenceType: 'SALE_TRADE_IN',
            referenceId: tradeIn.id,
            notes: `Reversión usado por cancelación ${sale.folio}`,
          });
        }
      }

      return tx.sale.update({
        where: { id: sale.id },
        data: {
          status: 'CANCELLED',
          cancelReason: dto.reason.trim(),
          cancelledAt: new Date(),
        },
      });
    });
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private prorateTradeInDiscount(
    items: { netBeforeTradeIn: number }[],
    tradeInTotal: number,
  ): number[] {
    if (tradeInTotal === 0) return items.map(() => 0);

    const totalNet = items.reduce((sum, i) => sum + i.netBeforeTradeIn, 0);
    const allocated = items.map((i) => round2((i.netBeforeTradeIn / totalNet) * tradeInTotal));
    let remainder = round2(tradeInTotal - allocated.reduce((sum, a) => sum + a, 0));

    for (let i = items.length - 1; i >= 0 && remainder !== 0; i--) {
      const room = round2(items[i].netBeforeTradeIn - allocated[i]);
      if (remainder > 0 && room > 0) {
        const add = Math.min(remainder, room);
        allocated[i] = round2(allocated[i] + add);
        remainder = round2(remainder - add);
      } else if (remainder < 0 && allocated[i] > 0) {
        const sub = Math.min(Math.abs(remainder), allocated[i]);
        allocated[i] = round2(allocated[i] - sub);
        remainder = round2(remainder + sub);
      }
    }

    return allocated;
  }

  private async resolveCustomerId(
    tx: Prisma.TransactionClient,
    companyId: number,
    requestedCustomerId?: number,
  ): Promise<number> {
    if (requestedCustomerId) {
      const customer = await tx.customer.findFirst({
        where: { id: requestedCustomerId, companyId, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!customer) {
        throw new NotFoundException(`Cliente ${requestedCustomerId} no encontrado o inactivo`);
      }
      return customer.id;
    }

    const cf = await tx.customer.findFirst({
      where: { companyId, nit: 'CF', isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!cf) {
      throw new BadRequestException('Debe indicar un customerId para la venta');
    }
    return cf.id;
  }

  private resolveSaleBranchId(actor: AuthenticatedUser, requestedBranchId?: number): number {
    if (actor.companyRole === 'EMPLOYEE') {
      if (!actor.branchId) {
        throw new ForbiddenException('El empleado no tiene una sucursal asignada');
      }
      return actor.branchId;
    }
    if (!requestedBranchId) {
      throw new BadRequestException('Debes indicar la sucursal (branchId) de la venta');
    }
    return requestedBranchId;
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
