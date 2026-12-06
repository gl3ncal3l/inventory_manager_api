import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type {
  InventoryUnitOrigin,
  MovementReference,
  MovementType,
  Prisma,
  SequenceType,
} from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { CloseCountDto } from './dto/close-count.dto.js';
import {
  AdjustmentDirection,
  type CreateAdjustmentDto,
} from './dto/create-adjustment.dto.js';
import type { CreateCountDto } from './dto/create-count.dto.js';
import type { InitialLoadDto } from './dto/initial-load.dto.js';
import type { ListMovementsQueryDto } from './dto/list-movements-query.dto.js';
import type { ListStockQueryDto } from './dto/list-stock-query.dto.js';
import type { ListUnitsQueryDto } from './dto/list-units-query.dto.js';
import type { RecordCountItemDto } from './dto/record-count-item.dto.js';
import type { ScanCountUnitDto } from './dto/scan-count-unit.dto.js';

const QR_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface ApplyMovementParams {
  companyId: number;
  productId: number;
  branchId: number;
  userId: number;
  type: MovementType;
  quantityDelta: number;
  unitId?: number | null;
  unitCost?: number | null;
  referenceType?: MovementReference | null;
  referenceId?: number | null;
  notes?: string | null;
  minStock?: number;
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Primitivas atómicas compartidas con compras, transferencias y ventas ─

  async nextFolio(
    tx: Prisma.TransactionClient,
    companyId: number,
    type: SequenceType,
  ): Promise<string> {
    const seq = await tx.companySequence.update({
      where: { companyId_type: { companyId, type } },
      data: { nextValue: { increment: 1 } },
    });
    const assigned = seq.nextValue - 1;
    return `${seq.prefix}${String(assigned).padStart(6, '0')}`;
  }

  generateUnitCode(): string {
    const bytes = randomBytes(8);
    let chars = '';
    for (let i = 0; i < 8; i++) {
      chars += QR_ALPHABET[bytes[i] % QR_ALPHABET.length];
    }
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
  }

  async applyStockMovement(tx: Prisma.TransactionClient, params: ApplyMovementParams) {
    const {
      companyId,
      productId,
      branchId,
      userId,
      type,
      quantityDelta,
      unitId,
      unitCost,
      referenceType,
      referenceId,
      notes,
      minStock,
    } = params;

    if (quantityDelta === 0) {
      throw new BadRequestException('La cantidad del movimiento no puede ser cero');
    }

    let stockBefore = 0;

    if (quantityDelta > 0) {
      const existing = await tx.stock.findUnique({
        where: { productId_branchId: { productId, branchId } },
        select: { quantity: true },
      });
      stockBefore = existing ? Number(existing.quantity) : 0;

      if (existing) {
        await tx.stock.update({
          where: { productId_branchId: { productId, branchId } },
          data: {
            quantity: { increment: quantityDelta },
            version: { increment: 1 },
            ...(minStock !== undefined ? { minStock } : {}),
          },
        });
      } else {
        await tx.stock.create({
          data: {
            companyId,
            productId,
            branchId,
            quantity: quantityDelta,
            minStock: minStock ?? 0,
          },
        });
      }
    } else {
      const absQty = Math.abs(quantityDelta);
      const existing = await tx.stock.findUnique({
        where: { productId_branchId: { productId, branchId } },
        select: { quantity: true },
      });
      stockBefore = existing ? Number(existing.quantity) : 0;

      const updated = await tx.stock.updateMany({
        where: {
          companyId,
          productId,
          branchId,
          quantity: { gte: absQty },
        },
        data: {
          quantity: { decrement: absQty },
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new BadRequestException('Stock insuficiente en la sucursal para completar la operación');
      }
    }

    const stockAfter = Number((stockBefore + quantityDelta).toFixed(3));

    return tx.inventoryMovement.create({
      data: {
        companyId,
        productId,
        branchId,
        unitId: unitId ?? null,
        userId,
        type,
        quantity: quantityDelta,
        stockBefore,
        stockAfter,
        unitCost: unitCost ?? null,
        referenceType: referenceType ?? null,
        referenceId: referenceId ?? null,
        notes: notes ?? null,
      },
    });
  }

  async createSerialUnits(
    tx: Prisma.TransactionClient,
    params: {
      companyId: number;
      productId: number;
      branchId: number;
      quantity: number;
      status: 'PENDING_LABEL' | 'IN_STOCK';
      origin: InventoryUnitOrigin;
      unitCost: number;
      createdById: number;
      purchaseItemId?: number | null;
    },
  ) {
    if (!Number.isInteger(params.quantity) || params.quantity < 1) {
      throw new BadRequestException('Los productos SERIAL requieren una cantidad entera positiva');
    }

    const createdUnits = [];
    for (let i = 0; i < params.quantity; i++) {
      const unit = await tx.inventoryUnit.create({
        data: {
          companyId: params.companyId,
          productId: params.productId,
          branchId: params.branchId,
          code: this.generateUnitCode(),
          status: params.status,
          origin: params.origin,
          unitCost: params.unitCost,
          createdById: params.createdById,
          purchaseItemId: params.purchaseItemId ?? null,
        },
      });
      createdUnits.push(unit);
    }
    return createdUnits;
  }

  // ─── Consultas de existencias y unidades QR ──────────────────────────────

  async listStock(actor: AuthenticatedUser, query: ListStockQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const branchId = this.resolveReadableBranchId(actor, query.branchId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.StockWhereInput = {
      companyId,
      ...(branchId ? { branchId } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(search
        ? {
            product: {
              OR: [{ name: { contains: search } }, { sku: { contains: search } }],
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.stock.findMany({
        where,
        orderBy: [{ branchId: 'asc' }, { product: { name: 'asc' } }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              condition: true,
              trackingMode: true,
              salePrice: true,
            },
          },
        },
      }),
      this.prisma.stock.count({ where }),
    ]);

    const items = query.lowStockOnly
      ? rows.filter((r) => Number(r.minStock) > 0 && Number(r.quantity) <= Number(r.minStock))
      : rows;

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async listUnits(actor: AuthenticatedUser, query: ListUnitsQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const branchId = this.resolveReadableBranchId(actor, query.branchId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.InventoryUnitWhereInput = {
      companyId,
      ...(branchId ? { branchId } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.origin ? { origin: query.origin } : {}),
      ...(query.code ? { code: { contains: query.code.trim().toUpperCase() } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.inventoryUnit.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          product: { select: { id: true, sku: true, name: true, condition: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.inventoryUnit.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findUnitByCode(actor: AuthenticatedUser, rawCode: string) {
    const companyId = this.requireCompanyId(actor);
    const code = rawCode.trim().toUpperCase();

    const unit = await this.prisma.inventoryUnit.findFirst({
      where: { companyId, code },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            condition: true,
            trackingMode: true,
            salePrice: true,
          },
        },
        branch: { select: { id: true, code: true, name: true } },
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            user: { select: { id: true, fullName: true } },
            branch: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!unit) {
      throw new NotFoundException(`Etiqueta QR "${code}" no encontrada`);
    }
    if (actor.companyRole === 'EMPLOYEE' && unit.branchId !== actor.branchId) {
      throw new ForbiddenException('Esta unidad pertenece a otra sucursal');
    }
    return unit;
  }

  // ─── Carga inicial y ajustes manuales (OWNER) ────────────────────────────

  async initialLoad(actor: AuthenticatedUser, dto: InitialLoadDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      await this.ensureActiveBranch(tx, companyId, dto.branchId);
      const results = [];

      for (const item of dto.items) {
        const product = await this.ensureActiveProduct(tx, companyId, item.productId);
        const unitCost = item.unitCost ?? Number(product.costPrice);

        if (product.trackingMode === 'SERIAL') {
          const units = await this.createSerialUnits(tx, {
            companyId,
            productId: product.id,
            branchId: dto.branchId,
            quantity: item.quantity,
            status: 'IN_STOCK',
            origin: 'INITIAL_LOAD',
            unitCost,
            createdById: actor.userId,
          });

          for (const unit of units) {
            await this.applyStockMovement(tx, {
              companyId,
              productId: product.id,
              branchId: dto.branchId,
              userId: actor.userId,
              type: 'ADJUSTMENT_IN',
              quantityDelta: 1,
              unitId: unit.id,
              unitCost,
              referenceType: 'ADJUSTMENT',
              notes: dto.notes?.trim() || 'Carga inicial de inventario',
              minStock: item.minStock,
            });
          }
          results.push({ productId: product.id, quantity: item.quantity, codes: units.map((u) => u.code) });
        } else {
          await this.applyStockMovement(tx, {
            companyId,
            productId: product.id,
            branchId: dto.branchId,
            userId: actor.userId,
            type: 'ADJUSTMENT_IN',
            quantityDelta: item.quantity,
            unitCost,
            referenceType: 'ADJUSTMENT',
            notes: dto.notes?.trim() || 'Carga inicial de inventario',
            minStock: item.minStock,
          });
          results.push({ productId: product.id, quantity: item.quantity, codes: [] });
        }
      }

      return { branchId: dto.branchId, items: results };
    });
  }

  async createAdjustment(actor: AuthenticatedUser, dto: CreateAdjustmentDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      await this.ensureActiveBranch(tx, companyId, dto.branchId);
      const product = await this.ensureActiveProduct(tx, companyId, dto.productId);
      const unitCost = dto.unitCost ?? Number(product.costPrice);

      if (product.trackingMode === 'SERIAL') {
        if (dto.direction === AdjustmentDirection.IN) {
          const qty = dto.quantity ?? 0;
          const units = await this.createSerialUnits(tx, {
            companyId,
            productId: product.id,
            branchId: dto.branchId,
            quantity: qty,
            status: 'IN_STOCK',
            origin: 'ADJUSTMENT',
            unitCost,
            createdById: actor.userId,
          });

          for (const unit of units) {
            await this.applyStockMovement(tx, {
              companyId,
              productId: product.id,
              branchId: dto.branchId,
              userId: actor.userId,
              type: 'ADJUSTMENT_IN',
              quantityDelta: 1,
              unitId: unit.id,
              unitCost,
              referenceType: 'ADJUSTMENT',
              notes: dto.notes.trim(),
            });
          }
          return { direction: 'IN', generatedCodes: units.map((u) => u.code) };
        }

        if (!dto.unitIds?.length) {
          throw new BadRequestException(
            'Para dar de baja un producto SERIAL debes indicar los IDs de las unidades (unitIds)',
          );
        }

        const units = await tx.inventoryUnit.findMany({
          where: {
            companyId,
            id: { in: dto.unitIds },
            productId: product.id,
            branchId: dto.branchId,
            status: 'IN_STOCK',
          },
        });
        if (units.length !== dto.unitIds.length) {
          throw new BadRequestException(
            'Una o más unidades no están en IN_STOCK en la sucursal indicada',
          );
        }

        for (const unit of units) {
          await tx.inventoryUnit.update({
            where: { id: unit.id },
            data: { status: 'WRITTEN_OFF' },
          });
          await this.applyStockMovement(tx, {
            companyId,
            productId: product.id,
            branchId: dto.branchId,
            userId: actor.userId,
            type: 'ADJUSTMENT_OUT',
            quantityDelta: -1,
            unitId: unit.id,
            unitCost: Number(unit.unitCost),
            referenceType: 'ADJUSTMENT',
            notes: dto.notes.trim(),
          });
        }
        return { direction: 'OUT', writtenOffUnitIds: units.map((u) => u.id) };
      }

      if (!dto.quantity) {
        throw new BadRequestException('La cantidad es requerida para productos QUANTITY');
      }

      const delta = dto.direction === AdjustmentDirection.IN ? dto.quantity : -dto.quantity;
      const movement = await this.applyStockMovement(tx, {
        companyId,
        productId: product.id,
        branchId: dto.branchId,
        userId: actor.userId,
        type: dto.direction === AdjustmentDirection.IN ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        quantityDelta: delta,
        unitCost,
        referenceType: 'ADJUSTMENT',
        notes: dto.notes.trim(),
      });

      return { direction: dto.direction, movementId: movement.id };
    });
  }

  async listMovements(actor: AuthenticatedUser, query: ListMovementsQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.InventoryMovementWhereInput = {
      companyId,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.unitId ? { unitId: query.unitId } : {}),
      ...(query.type ? { type: query.type } : {}),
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
      this.prisma.inventoryMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          product: { select: { id: true, sku: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          unit: { select: { id: true, code: true } },
          user: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async reconciliation(actor: AuthenticatedUser, branchId?: number) {
    const companyId = this.requireCompanyId(actor);

    const [stocks, unitCounts] = await Promise.all([
      this.prisma.stock.findMany({
        where: {
          companyId,
          ...(branchId ? { branchId } : {}),
          product: { trackingMode: 'SERIAL', deletedAt: null },
        },
        include: {
          product: { select: { id: true, sku: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.inventoryUnit.groupBy({
        by: ['productId', 'branchId'],
        where: {
          companyId,
          ...(branchId ? { branchId } : {}),
          status: 'IN_STOCK',
        },
        _count: { _all: true },
      }),
    ]);

    const unitCountMap = new Map(
      unitCounts.map((u) => [`${u.productId}:${u.branchId}`, u._count._all]),
    );

    const discrepancies = stocks
      .map((s) => {
        const expectedFromUnits = unitCountMap.get(`${s.productId}:${s.branchId}`) ?? 0;
        const stockQty = Number(s.quantity);
        return {
          branch: s.branch,
          product: s.product,
          stockQuantity: stockQty,
          inStockUnitsCount: expectedFromUnits,
          difference: stockQty - expectedFromUnits,
        };
      })
      .filter((row) => row.difference !== 0);

    return {
      checkedProducts: stocks.length,
      discrepanciesCount: discrepancies.length,
      discrepancies,
    };
  }

  // ─── Conteos físicos ciegos ──────────────────────────────────────────────

  async createCount(actor: AuthenticatedUser, dto: CreateCountDto) {
    const companyId = this.requireCompanyId(actor);
    await this.ensureActiveBranch(this.prisma, companyId, dto.branchId);

    const existingOpen = await this.prisma.inventoryCount.findFirst({
      where: { companyId, branchId: dto.branchId, status: 'OPEN' },
      select: { id: true },
    });
    if (existingOpen) {
      throw new ConflictException('Ya existe un conteo físico abierto en esta sucursal');
    }

    return this.prisma.inventoryCount.create({
      data: {
        companyId,
        branchId: dto.branchId,
        startedById: actor.userId,
        notes: dto.notes?.trim(),
      },
    });
  }

  async listCounts(actor: AuthenticatedUser, branchId?: number) {
    const companyId = this.requireCompanyId(actor);
    const effectiveBranchId = this.resolveReadableBranchId(actor, branchId);

    return this.prisma.inventoryCount.findMany({
      where: {
        companyId,
        ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
      },
      orderBy: { startedAt: 'desc' },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        startedBy: { select: { id: true, fullName: true } },
        closedBy: { select: { id: true, fullName: true } },
        _count: { select: { scans: true, items: true } },
      },
    });
  }

  async getCountDetail(actor: AuthenticatedUser, countId: number) {
    const companyId = this.requireCompanyId(actor);

    const count = await this.prisma.inventoryCount.findFirst({
      where: { id: countId, companyId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        scans: {
          orderBy: { scannedAt: 'desc' },
          include: {
            unit: {
              select: {
                id: true,
                code: true,
                productId: true,
                product: { select: { id: true, sku: true, name: true } },
              },
            },
            scannedBy: { select: { id: true, fullName: true } },
          },
        },
        items: {
          include: {
            product: { select: { id: true, sku: true, name: true } },
          },
        },
      },
    });

    if (!count) {
      throw new NotFoundException('Conteo físico no encontrado');
    }

    if (actor.companyRole === 'EMPLOYEE' && count.branchId !== actor.branchId) {
      throw new ForbiddenException('No tienes acceso a conteos de otra sucursal');
    }

    // Conteo ciego: mientras esté OPEN, el EMPLOYEE no ve esperados ni faltantes
    const isBlindForEmployee = actor.companyRole === 'EMPLOYEE' && count.status === 'OPEN';
    if (isBlindForEmployee) {
      return {
        ...count,
        items: count.items.map(({ expectedQty: _, ...rest }) => rest),
        reconciliation: null,
      };
    }

    const expectedUnits = await this.prisma.inventoryUnit.findMany({
      where: { companyId, branchId: count.branchId, status: 'IN_STOCK' },
      include: { product: { select: { id: true, sku: true, name: true } } },
    });

    const scannedUnitIds = new Set(count.scans.map((s) => s.unitId));
    const missingUnits = expectedUnits.filter((u) => !scannedUnitIds.has(u.id));

    return {
      ...count,
      reconciliation: {
        expectedSerialCount: expectedUnits.length,
        scannedSerialCount: count.scans.length,
        missingUnits,
      },
    };
  }

  async scanCountUnit(actor: AuthenticatedUser, countId: number, dto: ScanCountUnitDto) {
    const companyId = this.requireCompanyId(actor);
    const code = dto.code.trim().toUpperCase();

    const count = await this.prisma.inventoryCount.findFirst({
      where: { id: countId, companyId },
    });
    if (!count) {
      throw new NotFoundException('Conteo físico no encontrado');
    }
    if (count.status !== 'OPEN') {
      throw new BadRequestException('El conteo físico ya no está abierto');
    }
    if (actor.companyRole === 'EMPLOYEE' && count.branchId !== actor.branchId) {
      throw new ForbiddenException('Solo puedes escanear en conteos de tu sucursal');
    }

    const unit = await this.prisma.inventoryUnit.findFirst({
      where: { companyId, code },
      include: { product: { select: { id: true, sku: true, name: true } } },
    });
    if (!unit) {
      throw new NotFoundException(`Etiqueta QR "${code}" no encontrada`);
    }
    if (unit.branchId !== count.branchId || unit.status !== 'IN_STOCK') {
      throw new BadRequestException(
        `La unidad "${code}" no está disponible (IN_STOCK) en esta sucursal`,
      );
    }

    const existingScan = await this.prisma.inventoryCountScan.findUnique({
      where: { countId_unitId: { countId, unitId: unit.id } },
    });
    if (existingScan) {
      return { alreadyScanned: true, scan: existingScan, unit };
    }

    const scan = await this.prisma.inventoryCountScan.create({
      data: {
        companyId,
        countId,
        unitId: unit.id,
        scannedById: actor.userId,
      },
    });

    return { alreadyScanned: false, scan, unit };
  }

  async recordCountItem(actor: AuthenticatedUser, countId: number, dto: RecordCountItemDto) {
    const companyId = this.requireCompanyId(actor);
    const count = await this.prisma.inventoryCount.findFirst({
      where: { id: countId, companyId },
    });
    if (!count) {
      throw new NotFoundException('Conteo físico no encontrado');
    }
    if (count.status !== 'OPEN') {
      throw new BadRequestException('El conteo físico ya no está abierto');
    }
    if (actor.companyRole === 'EMPLOYEE' && count.branchId !== actor.branchId) {
      throw new ForbiddenException('Solo puedes registrar conteos de tu sucursal');
    }

    const product = await this.ensureActiveProduct(this.prisma, companyId, dto.productId);
    if (product.trackingMode !== 'QUANTITY') {
      throw new BadRequestException('Los productos SERIAL se cuentan escaneando su código QR');
    }

    const stock = await this.prisma.stock.findUnique({
      where: { productId_branchId: { productId: product.id, branchId: count.branchId } },
      select: { quantity: true },
    });
    const expectedQty = stock ? Number(stock.quantity) : 0;

    return this.prisma.inventoryCountItem.upsert({
      where: { countId_productId: { countId, productId: product.id } },
      update: { countedQty: dto.countedQty, expectedQty },
      create: {
        companyId,
        countId,
        productId: product.id,
        expectedQty,
        countedQty: dto.countedQty,
      },
    });
  }

  async closeCount(actor: AuthenticatedUser, countId: number, dto: CloseCountDto) {
    const companyId = this.requireCompanyId(actor);

    return this.prisma.$transaction(async (tx) => {
      const count = await tx.inventoryCount.findFirst({
        where: { id: countId, companyId },
        include: { scans: true, items: true },
      });
      if (!count) {
        throw new NotFoundException('Conteo físico no encontrado');
      }
      if (count.status !== 'OPEN') {
        throw new BadRequestException('El conteo físico ya fue cerrado o cancelado');
      }

      if (dto.applyAdjustments) {
        const expectedUnits = await tx.inventoryUnit.findMany({
          where: { companyId, branchId: count.branchId, status: 'IN_STOCK' },
        });
        const scannedUnitIds = new Set(count.scans.map((s) => s.unitId));
        const missingUnits = expectedUnits.filter((u) => !scannedUnitIds.has(u.id));

        for (const unit of missingUnits) {
          await tx.inventoryUnit.update({
            where: { id: unit.id },
            data: { status: 'WRITTEN_OFF' },
          });
          await this.applyStockMovement(tx, {
            companyId,
            productId: unit.productId,
            branchId: count.branchId,
            userId: actor.userId,
            type: 'ADJUSTMENT_OUT',
            quantityDelta: -1,
            unitId: unit.id,
            unitCost: Number(unit.unitCost),
            referenceType: 'INVENTORY_COUNT',
            referenceId: count.id,
            notes: dto.notes?.trim() || `Faltante en conteo físico #${count.id}`,
          });
        }

        for (const item of count.items) {
          const diff = Number(item.countedQty) - Number(item.expectedQty);
          if (diff === 0) continue;
          await this.applyStockMovement(tx, {
            companyId,
            productId: item.productId,
            branchId: count.branchId,
            userId: actor.userId,
            type: diff > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
            quantityDelta: diff,
            referenceType: 'INVENTORY_COUNT',
            referenceId: count.id,
            notes: dto.notes?.trim() || `Ajuste por conteo físico #${count.id}`,
          });
        }
      }

      return tx.inventoryCount.update({
        where: { id: countId },
        data: {
          status: 'CLOSED',
          closedById: actor.userId,
          closedAt: new Date(),
          ...(dto.notes ? { notes: dto.notes.trim() } : {}),
        },
      });
    });
  }

  async cancelCount(actor: AuthenticatedUser, countId: number) {
    const companyId = this.requireCompanyId(actor);
    const count = await this.prisma.inventoryCount.findFirst({
      where: { id: countId, companyId },
    });
    if (!count) {
      throw new NotFoundException('Conteo físico no encontrado');
    }
    if (count.status !== 'OPEN') {
      throw new BadRequestException('Solo se pueden cancelar conteos abiertos');
    }

    return this.prisma.inventoryCount.update({
      where: { id: countId },
      data: { status: 'CANCELLED', closedById: actor.userId, closedAt: new Date() },
    });
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  async ensureActiveBranch(
    tx: Prisma.TransactionClient | PrismaService,
    companyId: number,
    branchId: number,
  ) {
    const branch = await tx.branch.findFirst({
      where: { id: branchId, companyId, isActive: true, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!branch) {
      throw new NotFoundException(`Sucursal ${branchId} no encontrada o inactiva`);
    }
    return branch;
  }

  async ensureActiveProduct(
    tx: Prisma.TransactionClient | PrismaService,
    companyId: number,
    productId: number,
  ) {
    const product = await tx.product.findFirst({
      where: { id: productId, companyId, isActive: true, deletedAt: null },
    });
    if (!product) {
      throw new NotFoundException(`Producto ${productId} no encontrado o inactivo`);
    }
    return product;
  }

  private resolveReadableBranchId(actor: AuthenticatedUser, requestedBranchId?: number): number | undefined {
    if (actor.companyRole === 'EMPLOYEE') {
      return actor.branchId ?? undefined;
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
