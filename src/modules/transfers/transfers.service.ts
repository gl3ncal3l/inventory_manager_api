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
import type { CreateTransferDto } from './dto/create-transfer.dto.js';
import type { ListTransfersQueryDto } from './dto/list-transfers-query.dto.js';
import type { ReceiveTransferDto } from './dto/receive-transfer.dto.js';
import type { ScanTransferUnitDto } from './dto/scan-transfer-unit.dto.js';

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreateTransferDto) {
    const companyId = this.requireCompanyId(actor);
    if (dto.fromBranchId === dto.toBranchId) {
      throw new BadRequestException('La sucursal de origen y destino deben ser distintas');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.inventoryService.ensureActiveBranch(tx, companyId, dto.fromBranchId);
      await this.inventoryService.ensureActiveBranch(tx, companyId, dto.toBranchId);

      const seenProducts = new Set<number>();
      const itemInputs: {
        productId: number;
        quantitySent: number;
        unitIds: number[];
      }[] = [];

      for (const item of dto.items) {
        if (seenProducts.has(item.productId)) {
          throw new BadRequestException(`Producto duplicado en la transferencia: ${item.productId}`);
        }
        seenProducts.add(item.productId);

        const product = await this.inventoryService.ensureActiveProduct(
          tx,
          companyId,
          item.productId,
        );

        if (product.trackingMode === 'SERIAL') {
          const unitIds = item.unitIds ?? [];
          if (!Number.isInteger(item.quantitySent) || unitIds.length !== item.quantitySent) {
            throw new BadRequestException(
              `El producto SERIAL "${product.name}" requiere indicar exactamente ${item.quantitySent} unitIds`,
            );
          }

          const validUnits = await tx.inventoryUnit.findMany({
            where: {
              companyId,
              id: { in: unitIds },
              productId: product.id,
              branchId: dto.fromBranchId,
              status: 'IN_STOCK',
            },
            select: { id: true },
          });
          if (validUnits.length !== unitIds.length) {
            throw new BadRequestException(
              `Una o más unidades de "${product.name}" no están disponibles en la sucursal origen`,
            );
          }

          itemInputs.push({ productId: item.productId, quantitySent: item.quantitySent, unitIds });
        } else {
          itemInputs.push({
            productId: item.productId,
            quantitySent: item.quantitySent,
            unitIds: [],
          });
        }
      }

      const folio = await this.inventoryService.nextFolio(tx, companyId, 'TRANSFER');

      const transfer = await tx.inventoryTransfer.create({
        data: {
          companyId,
          folio,
          fromBranchId: dto.fromBranchId,
          toBranchId: dto.toBranchId,
          status: 'DRAFT',
          createdById: actor.userId,
          notes: dto.notes?.trim(),
        },
      });

      for (const item of itemInputs) {
        const createdItem = await tx.inventoryTransferItem.create({
          data: {
            companyId,
            transferId: transfer.id,
            productId: item.productId,
            quantitySent: item.quantitySent,
          },
        });

        if (item.unitIds.length > 0) {
          await tx.inventoryTransferUnit.createMany({
            data: item.unitIds.map((unitId) => ({
              companyId,
              transferItemId: createdItem.id,
              unitId,
            })),
          });
        }
      }

      return tx.inventoryTransfer.findUniqueOrThrow({
        where: { id: transfer.id },
        include: {
          fromBranch: { select: { id: true, code: true, name: true } },
          toBranch: { select: { id: true, code: true, name: true } },
          items: {
            include: {
              product: { select: { id: true, sku: true, name: true, trackingMode: true } },
              units: { include: { unit: { select: { id: true, code: true } } } },
            },
          },
        },
      });
    });
  }

  async list(actor: AuthenticatedUser, query: ListTransfersQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.InventoryTransferWhereInput = {
      companyId,
      ...(query.status ? { status: query.status } : {}),
      ...(actor.companyRole === 'EMPLOYEE' && actor.branchId
        ? { OR: [{ fromBranchId: actor.branchId }, { toBranchId: actor.branchId }] }
        : {
            ...(query.fromBranchId ? { fromBranchId: query.fromBranchId } : {}),
            ...(query.toBranchId ? { toBranchId: query.toBranchId } : {}),
          }),
    };

    const [items, total] = await Promise.all([
      this.prisma.inventoryTransfer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          fromBranch: { select: { id: true, code: true, name: true } },
          toBranch: { select: { id: true, code: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.inventoryTransfer.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, transferId: number) {
    const companyId = this.requireCompanyId(actor);
    const transfer = await this.prisma.inventoryTransfer.findFirst({
      where: { id: transferId, companyId },
      include: {
        fromBranch: { select: { id: true, code: true, name: true } },
        toBranch: { select: { id: true, code: true, name: true } },
        items: {
          include: {
            product: { select: { id: true, sku: true, name: true, trackingMode: true } },
            units: { include: { unit: { select: { id: true, code: true, status: true } } } },
          },
        },
      },
    });
    if (!transfer) {
      throw new NotFoundException('Transferencia no encontrada');
    }

    if (
      actor.companyRole === 'EMPLOYEE' &&
      transfer.fromBranchId !== actor.branchId &&
      transfer.toBranchId !== actor.branchId
    ) {
      throw new ForbiddenException('No tienes acceso a esta transferencia');
    }

    return transfer;
  }

  async ship(actor: AuthenticatedUser, transferId: number) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.inventoryTransfer.findFirst({
        where: { id: transferId, companyId },
        include: {
          items: {
            include: {
              product: true,
              units: { include: { unit: true } },
            },
          },
        },
      });
      if (!transfer) {
        throw new NotFoundException('Transferencia no encontrada');
      }
      if (transfer.status !== 'DRAFT') {
        throw new BadRequestException('Solo se pueden despachar transferencias en borrador');
      }

      for (const item of transfer.items) {
        if (item.product.trackingMode === 'SERIAL') {
          for (const tu of item.units) {
            if (tu.unit.branchId !== transfer.fromBranchId || tu.unit.status !== 'IN_STOCK') {
              throw new BadRequestException(
                `La unidad "${tu.unit.code}" ya no está disponible en la sucursal origen`,
              );
            }

            await tx.inventoryUnit.update({
              where: { id: tu.unitId },
              data: { status: 'IN_TRANSIT' },
            });

            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: item.productId,
              branchId: transfer.fromBranchId,
              userId: actor.userId,
              type: 'TRANSFER_OUT',
              quantityDelta: -1,
              unitId: tu.unitId,
              unitCost: Number(tu.unit.unitCost),
              referenceType: 'TRANSFER',
              referenceId: transfer.id,
              notes: `Salida por transferencia ${transfer.folio}`,
            });
          }
        } else {
          await this.inventoryService.applyStockMovement(tx, {
            companyId,
            productId: item.productId,
            branchId: transfer.fromBranchId,
            userId: actor.userId,
            type: 'TRANSFER_OUT',
            quantityDelta: -Number(item.quantitySent),
            referenceType: 'TRANSFER',
            referenceId: transfer.id,
            notes: `Salida por transferencia ${transfer.folio}`,
          });
        }
      }

      return tx.inventoryTransfer.update({
        where: { id: transferId },
        data: { status: 'IN_TRANSIT', shippedById: actor.userId, shippedAt: new Date() },
      });
    });
  }

  async receiveScan(actor: AuthenticatedUser, transferId: number, dto: ScanTransferUnitDto) {
    const companyId = this.requireCompanyId(actor);
    const code = dto.code.trim().toUpperCase();

    const transfer = await this.prisma.inventoryTransfer.findFirst({
      where: { id: transferId, companyId },
      select: { id: true, toBranchId: true, status: true },
    });
    if (!transfer) {
      throw new NotFoundException('Transferencia no encontrada');
    }
    if (transfer.status !== 'IN_TRANSIT') {
      throw new BadRequestException('La transferencia debe estar en tránsito para escanear');
    }
    if (actor.companyRole === 'EMPLOYEE' && actor.branchId !== transfer.toBranchId) {
      throw new ForbiddenException('Solo personal de la sucursal destino puede recibir');
    }

    const transferUnit = await this.prisma.inventoryTransferUnit.findFirst({
      where: {
        companyId,
        transferItem: { transferId },
        unit: { code },
      },
      include: {
        unit: {
          select: {
            id: true,
            code: true,
            product: { select: { id: true, sku: true, name: true } },
          },
        },
      },
    });

    if (!transferUnit) {
      throw new NotFoundException(`La etiqueta QR "${code}" no pertenece a esta transferencia`);
    }

    if (transferUnit.receivedAt) {
      return { alreadyScanned: true, transferUnit };
    }

    const updated = await this.prisma.inventoryTransferUnit.update({
      where: {
        transferItemId_unitId: {
          transferItemId: transferUnit.transferItemId,
          unitId: transferUnit.unitId,
        },
      },
      data: { receivedAt: new Date(), receivedById: actor.userId },
      include: {
        unit: {
          select: {
            id: true,
            code: true,
            product: { select: { id: true, sku: true, name: true } },
          },
        },
      },
    });

    return { alreadyScanned: false, transferUnit: updated };
  }

  async receive(actor: AuthenticatedUser, transferId: number, dto: ReceiveTransferDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.inventoryTransfer.findFirst({
        where: { id: transferId, companyId },
        include: {
          items: {
            include: {
              product: true,
              units: { include: { unit: true } },
            },
          },
        },
      });
      if (!transfer) {
        throw new NotFoundException('Transferencia no encontrada');
      }
      if (transfer.status !== 'IN_TRANSIT') {
        throw new BadRequestException('Solo se pueden recibir transferencias en tránsito');
      }
      if (actor.companyRole === 'EMPLOYEE' && actor.branchId !== transfer.toBranchId) {
        throw new ForbiddenException('Solo personal de la sucursal destino puede recibir');
      }

      const overrideMap = new Map(
        (dto.items ?? []).map((i) => [i.productId, i.quantityReceived]),
      );

      for (const item of transfer.items) {
        if (item.product.trackingMode === 'SERIAL') {
          const pendingCodes = item.units
            .filter((u) => !u.receivedAt)
            .map((u) => u.unit.code);
          if (pendingCodes.length > 0) {
            throw new BadRequestException(
              `Faltan etiquetas por escanear antes de confirmar recepción: ${pendingCodes.join(', ')}`,
            );
          }

          for (const tu of item.units) {
            await tx.inventoryUnit.update({
              where: { id: tu.unitId },
              data: { branchId: transfer.toBranchId, status: 'IN_STOCK' },
            });
            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: item.productId,
              branchId: transfer.toBranchId,
              userId: actor.userId,
              type: 'TRANSFER_IN',
              quantityDelta: 1,
              unitId: tu.unitId,
              unitCost: Number(tu.unit.unitCost),
              referenceType: 'TRANSFER',
              referenceId: transfer.id,
              notes: `Recepción transferencia ${transfer.folio}`,
            });
          }

          await tx.inventoryTransferItem.update({
            where: { id: item.id },
            data: { quantityReceived: item.units.length },
          });
        } else {
          const sentQty = Number(item.quantitySent);
          const receivedQty = overrideMap.get(item.productId) ?? sentQty;
          if (receivedQty < 0 || receivedQty > sentQty) {
            throw new BadRequestException(
              `Cantidad recibida inválida para "${item.product.name}" (máximo ${sentQty})`,
            );
          }

          await tx.inventoryTransferItem.update({
            where: { id: item.id },
            data: { quantityReceived: receivedQty },
          });

          if (receivedQty > 0) {
            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: item.productId,
              branchId: transfer.toBranchId,
              userId: actor.userId,
              type: 'TRANSFER_IN',
              quantityDelta: receivedQty,
              referenceType: 'TRANSFER',
              referenceId: transfer.id,
              notes: `Recepción transferencia ${transfer.folio}`,
            });
          }
        }
      }

      return tx.inventoryTransfer.update({
        where: { id: transferId },
        data: { status: 'RECEIVED', receivedById: actor.userId, receivedAt: new Date() },
      });
    });
  }

  async cancel(actor: AuthenticatedUser, transferId: number) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.inventoryTransfer.findFirst({
        where: { id: transferId, companyId },
        include: {
          items: {
            include: {
              product: true,
              units: { include: { unit: true } },
            },
          },
        },
      });
      if (!transfer) {
        throw new NotFoundException('Transferencia no encontrada');
      }
      if (transfer.status === 'RECEIVED' || transfer.status === 'CANCELLED') {
        throw new BadRequestException('No se puede cancelar una transferencia recibida o ya cancelada');
      }

      if (transfer.status === 'IN_TRANSIT') {
        for (const item of transfer.items) {
          if (item.product.trackingMode === 'SERIAL') {
            for (const tu of item.units) {
              await tx.inventoryUnit.update({
                where: { id: tu.unitId },
                data: { status: 'IN_STOCK' },
              });
              await this.inventoryService.applyStockMovement(tx, {
                companyId,
                productId: item.productId,
                branchId: transfer.fromBranchId,
                userId: actor.userId,
                type: 'TRANSFER_IN',
                quantityDelta: 1,
                unitId: tu.unitId,
                unitCost: Number(tu.unit.unitCost),
                referenceType: 'TRANSFER',
                referenceId: transfer.id,
                notes: `Reversión transferencia cancelada ${transfer.folio}`,
              });
            }
          } else {
            await this.inventoryService.applyStockMovement(tx, {
              companyId,
              productId: item.productId,
              branchId: transfer.fromBranchId,
              userId: actor.userId,
              type: 'TRANSFER_IN',
              quantityDelta: Number(item.quantitySent),
              referenceType: 'TRANSFER',
              referenceId: transfer.id,
              notes: `Reversión transferencia cancelada ${transfer.folio}`,
            });
          }
        }
      }

      return tx.inventoryTransfer.update({
        where: { id: transferId },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
    });
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
