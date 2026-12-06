import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import type { CreatePurchaseDto, PurchaseItemInputDto } from './dto/create-purchase.dto.js';
import type { ListPurchasesQueryDto } from './dto/list-purchases-query.dto.js';
import type { ScanPurchaseLabelDto } from './dto/scan-purchase-label.dto.js';
import type { UpdatePurchaseDto } from './dto/update-purchase.dto.js';

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreatePurchaseDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      await this.ensureSupplier(tx, companyId, dto.supplierId);
      await this.inventoryService.ensureActiveBranch(tx, companyId, dto.branchId);

      const prepared = await this.prepareItems(tx, companyId, dto.items);
      const folio = await this.inventoryService.nextFolio(tx, companyId, 'PURCHASE');

      return tx.purchase.create({
        data: {
          companyId,
          folio,
          supplierId: dto.supplierId,
          branchId: dto.branchId,
          userId: actor.userId,
          status: 'DRAFT',
          invoiceNumber: dto.invoiceNumber?.trim(),
          subtotal: prepared.subtotal,
          tax: prepared.tax,
          total: prepared.total,
          notes: dto.notes?.trim(),
          items: { create: prepared.rows },
        },
        include: {
          supplier: { select: { id: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          items: { include: { product: { select: { id: true, sku: true, name: true } } } },
        },
      });
    });
  }

  async list(actor: AuthenticatedUser, query: ListPurchasesQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.PurchaseWhereInput = {
      companyId,
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.purchase.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, purchaseId: number) {
    const companyId = this.requireCompanyId(actor);
    const purchase = await this.prisma.purchase.findFirst({
      where: { id: purchaseId, companyId },
      include: {
        supplier: { select: { id: true, name: true, nit: true } },
        branch: { select: { id: true, code: true, name: true } },
        user: { select: { id: true, fullName: true } },
        items: {
          include: {
            product: { select: { id: true, sku: true, name: true, trackingMode: true } },
            inventoryUnits: { select: { id: true, code: true, status: true } },
          },
        },
      },
    });
    if (!purchase) {
      throw new NotFoundException('Compra no encontrada');
    }
    return purchase;
  }

  async update(actor: AuthenticatedUser, purchaseId: number, dto: UpdatePurchaseDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.purchase.findFirst({
        where: { id: purchaseId, companyId },
      });
      if (!current) {
        throw new NotFoundException('Compra no encontrada');
      }
      if (current.status !== 'DRAFT') {
        throw new BadRequestException('Solo se pueden editar compras en borrador');
      }

      if (dto.supplierId !== undefined) {
        await this.ensureSupplier(tx, companyId, dto.supplierId);
      }
      if (dto.branchId !== undefined) {
        await this.inventoryService.ensureActiveBranch(tx, companyId, dto.branchId);
      }

      let totalsData: { subtotal: number; tax: number; total: number } | undefined;
      if (dto.items) {
        const prepared = await this.prepareItems(tx, companyId, dto.items);
        await tx.purchaseItem.deleteMany({ where: { purchaseId } });
        await tx.purchaseItem.createMany({
          data: prepared.rows.map((r) => ({ ...r, purchaseId })),
        });
        totalsData = {
          subtotal: prepared.subtotal,
          tax: prepared.tax,
          total: prepared.total,
        };
      }

      return tx.purchase.update({
        where: { id: purchaseId },
        data: {
          ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
          ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
          ...(dto.invoiceNumber !== undefined
            ? { invoiceNumber: dto.invoiceNumber?.trim() || null }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          ...(totalsData ?? {}),
        },
        include: {
          items: { include: { product: { select: { id: true, sku: true, name: true } } } },
        },
      });
    });
  }

  async receive(actor: AuthenticatedUser, purchaseId: number) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: purchaseId, companyId },
        include: { items: { include: { product: true } } },
      });
      if (!purchase) {
        throw new NotFoundException('Compra no encontrada');
      }
      if (purchase.status !== 'DRAFT') {
        throw new BadRequestException('La compra ya fue recibida o cancelada');
      }

      const generatedLabels: { productId: number; sku: string; name: string; codes: string[] }[] = [];

      for (const item of purchase.items) {
        const unitCost = Number(item.unitCost);
        await tx.product.update({
          where: { id: item.productId },
          data: { costPrice: unitCost },
        });

        if (item.product.trackingMode === 'SERIAL') {
          const units = await this.inventoryService.createSerialUnits(tx, {
            companyId,
            productId: item.productId,
            branchId: purchase.branchId,
            quantity: Number(item.quantity),
            status: 'PENDING_LABEL',
            origin: 'PURCHASE',
            unitCost,
            createdById: actor.userId,
            purchaseItemId: item.id,
          });
          generatedLabels.push({
            productId: item.productId,
            sku: item.product.sku,
            name: item.product.name,
            codes: units.map((u) => u.code),
          });
        } else {
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: item.productId,
            branchId: purchase.branchId,
            userId: actor.userId,
            type: 'PURCHASE_IN',
            quantityDelta: Number(item.quantity),
            unitCost,
            referenceType: 'PURCHASE',
            referenceId: purchase.id,
            notes: `Recepción compra ${purchase.folio}`,
          });
        }
      }

      const updated = await tx.purchase.update({
        where: { id: purchaseId },
        data: { status: 'RECEIVED', receivedAt: new Date() },
      });

      return { purchase: updated, generatedLabels };
    });
  }

  async scanLabel(actor: AuthenticatedUser, purchaseId: number, dto: ScanPurchaseLabelDto) {
    const companyId = this.requireCompanyId(actor);
    const code = dto.code.trim().toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: purchaseId, companyId },
        select: { id: true, folio: true, status: true, branchId: true },
      });
      if (!purchase) {
        throw new NotFoundException('Compra no encontrada');
      }
      if (purchase.status !== 'RECEIVED') {
        throw new BadRequestException('La compra debe estar en estado RECEIVED para escanear etiquetas');
      }

      const unit = await tx.inventoryUnit.findFirst({
        where: {
          companyId,
          code,
          purchaseItem: { purchaseId },
        },
        include: { product: { select: { id: true, sku: true, name: true } } },
      });
      if (!unit) {
        throw new NotFoundException(`La etiqueta QR "${code}" no pertenece a esta compra`);
      }

      if (unit.status === 'IN_STOCK') {
        return { alreadyConfirmed: true, unit };
      }
      if (unit.status !== 'PENDING_LABEL') {
        throw new BadRequestException(`La unidad "${code}" tiene estado ${unit.status}`);
      }

      const updatedUnit = await tx.inventoryUnit.update({
        where: { id: unit.id },
        data: { status: 'IN_STOCK' },
        include: { product: { select: { id: true, sku: true, name: true } } },
      });

      await this.inventoryService.applyStockMovement(tx, {
        companyId,
        productId: unit.productId,
        branchId: purchase.branchId,
        userId: actor.userId,
        type: 'PURCHASE_IN',
        quantityDelta: 1,
        unitId: unit.id,
        unitCost: Number(unit.unitCost),
        referenceType: 'PURCHASE',
        referenceId: purchase.id,
        notes: `Etiqueta confirmada compra ${purchase.folio}`,
      });

      return { alreadyConfirmed: false, unit: updatedUnit };
    });
  }

  async confirmAllLabels(actor: AuthenticatedUser, purchaseId: number) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: purchaseId, companyId },
        select: { id: true, folio: true, status: true, branchId: true },
      });
      if (!purchase) {
        throw new NotFoundException('Compra no encontrada');
      }
      if (purchase.status !== 'RECEIVED') {
        throw new BadRequestException('La compra debe estar en estado RECEIVED');
      }

      const pendingUnits = await tx.inventoryUnit.findMany({
        where: {
          companyId,
          status: 'PENDING_LABEL',
          purchaseItem: { purchaseId },
        },
      });

      for (const unit of pendingUnits) {
        await tx.inventoryUnit.update({
          where: { id: unit.id },
          data: { status: 'IN_STOCK' },
        });
        await this.inventoryService.applyStockMovement(tx, {
          companyId,
          productId: unit.productId,
          branchId: purchase.branchId,
          userId: actor.userId,
          type: 'PURCHASE_IN',
          quantityDelta: 1,
          unitId: unit.id,
          unitCost: Number(unit.unitCost),
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          notes: `Confirmación por lote compra ${purchase.folio}`,
        });
      }

      return { confirmedCount: pendingUnits.length };
    });
  }

  async cancel(actor: AuthenticatedUser, purchaseId: number) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: purchaseId, companyId },
        include: {
          items: { include: { product: { select: { trackingMode: true } } } },
        },
      });
      if (!purchase) {
        throw new NotFoundException('Compra no encontrada');
      }
      if (purchase.status === 'CANCELLED') {
        throw new BadRequestException('La compra ya fue cancelada');
      }

      if (purchase.status === 'RECEIVED') {
        const hasQuantityItems = purchase.items.some((i) => i.product.trackingMode === 'QUANTITY');
        const nonPendingUnits = await tx.inventoryUnit.count({
          where: {
            companyId,
            purchaseItem: { purchaseId },
            status: { not: 'PENDING_LABEL' },
          },
        });

        if (hasQuantityItems || nonPendingUnits > 0) {
          throw new BadRequestException(
            'No se puede cancelar una compra recibida que ya ingresó artículos al stock',
          );
        }

        await tx.inventoryUnit.deleteMany({
          where: { companyId, purchaseItem: { purchaseId }, status: 'PENDING_LABEL' },
        });
      }

      return tx.purchase.update({
        where: { id: purchaseId },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
    });
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private async ensureSupplier(tx: Prisma.TransactionClient, companyId: number, supplierId: number) {
    const supplier = await tx.supplier.findFirst({
      where: { id: supplierId, companyId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!supplier) {
      throw new NotFoundException(`Proveedor ${supplierId} no encontrado o inactivo`);
    }
  }

  private async prepareItems(
    tx: Prisma.TransactionClient,
    companyId: number,
    items: PurchaseItemInputDto[],
  ) {
    const seen = new Set<number>();
    const rows: {
      productId: number;
      quantity: number;
      unitCost: number;
      taxRate: number;
      subtotal: number;
    }[] = [];

    let subtotal = 0;
    let tax = 0;

    for (const item of items) {
      if (seen.has(item.productId)) {
        throw new BadRequestException(`Producto duplicado en la compra: ${item.productId}`);
      }
      seen.add(item.productId);

      const product = await this.inventoryService.ensureActiveProduct(tx, companyId, item.productId);
      if (product.trackingMode === 'SERIAL' && !Number.isInteger(item.quantity)) {
        throw new BadRequestException(
          `El producto "${product.name}" requiere una cantidad entera por ser SERIAL`,
        );
      }

      const taxRate = item.taxRate ?? Number(product.taxRate);
      const lineSubtotal = Number((item.quantity * item.unitCost).toFixed(2));
      const lineTax = Number((lineSubtotal * taxRate).toFixed(2));

      subtotal = Number((subtotal + lineSubtotal).toFixed(2));
      tax = Number((tax + lineTax).toFixed(2));

      rows.push({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.unitCost,
        taxRate,
        subtotal: lineSubtotal,
      });
    }

    return {
      rows,
      subtotal,
      tax,
      total: Number((subtotal + tax).toFixed(2)),
    };
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
