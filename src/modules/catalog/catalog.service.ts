import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import type { UpdateCategoryDto } from './dto/update-category.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Unidades globales ──────────────────────────────────────────────────

  async listUnits() {
    return this.prisma.unit.findMany({
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true, allowsDecimals: true },
    });
  }

  // ─── Categorías ─────────────────────────────────────────────────────────

  async createCategory(actor: AuthenticatedUser, dto: CreateCategoryDto) {
    const companyId = this.requireCompanyId(actor);
    const name = dto.name.trim();

    if (dto.parentId) {
      await this.ensureCategoryExists(companyId, dto.parentId);
    }

    return this.prisma.category.create({
      data: {
        companyId,
        parentId: dto.parentId ?? null,
        name,
        description: dto.description?.trim(),
      },
    });
  }

  async listCategories(actor: AuthenticatedUser, isActive?: boolean) {
    const companyId = this.requireCompanyId(actor);
    return this.prisma.category.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(isActive !== undefined ? { isActive } : {}),
      },
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { products: true, children: true } },
      },
    });
  }

  async updateCategory(actor: AuthenticatedUser, categoryId: number, dto: UpdateCategoryDto) {
    const companyId = this.requireCompanyId(actor);
    await this.ensureCategoryExists(companyId, categoryId);

    if (dto.parentId !== undefined && dto.parentId !== null) {
      if (dto.parentId === categoryId) {
        throw new BadRequestException('Una categoría no puede ser padre de sí misma');
      }
      await this.ensureCategoryExists(companyId, dto.parentId);
      await this.ensureNoCategoryCycle(companyId, categoryId, dto.parentId);
    }

    return this.prisma.category.update({
      where: { id: categoryId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async removeCategory(actor: AuthenticatedUser, categoryId: number) {
    const companyId = this.requireCompanyId(actor);
    await this.ensureCategoryExists(companyId, categoryId);

    const [activeChildren, activeProducts] = await Promise.all([
      this.prisma.category.count({
        where: { companyId, parentId: categoryId, deletedAt: null },
      }),
      this.prisma.product.count({
        where: { companyId, categoryId, deletedAt: null },
      }),
    ]);

    if (activeChildren > 0) {
      throw new BadRequestException('No se puede eliminar una categoría con subcategorías activas');
    }
    if (activeProducts > 0) {
      throw new BadRequestException('No se puede eliminar una categoría con productos asociados');
    }

    return this.prisma.category.update({
      where: { id: categoryId },
      data: { isActive: false, deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    });
  }

  // ─── Productos ──────────────────────────────────────────────────────────

  async createProduct(actor: AuthenticatedUser, dto: CreateProductDto) {
    const companyId = this.requireCompanyId(actor);
    const sku = dto.sku.trim().toUpperCase();
    const barcode = dto.barcode?.trim() || null;
    const condition = dto.condition ?? 'NEW';

    if (dto.tradeInValue !== undefined && condition !== 'USED') {
      throw new BadRequestException(
        'Solo los productos con condición USED pueden tener valor de toma a cuenta (tradeInValue)',
      );
    }

    await this.ensureCategoryExists(companyId, dto.categoryId);

    const unit = await this.prisma.unit.findUnique({
      where: { id: dto.unitId },
      select: { id: true },
    });
    if (!unit) {
      throw new BadRequestException(`La unidad ${dto.unitId} no existe`);
    }

    const existingSku = await this.prisma.product.findUnique({
      where: { companyId_sku: { companyId, sku } },
      select: { id: true },
    });
    if (existingSku) {
      throw new ConflictException(`Ya existe un producto con el SKU "${sku}"`);
    }

    let taxRate = dto.taxRate;
    if (taxRate === undefined) {
      const company = await this.prisma.company.findUniqueOrThrow({
        where: { id: companyId },
        select: { defaultTaxRate: true },
      });
      taxRate = Number(company.defaultTaxRate);
    }

    return this.prisma.product.create({
      data: {
        companyId,
        sku,
        barcode,
        name: dto.name.trim(),
        description: dto.description?.trim(),
        categoryId: dto.categoryId,
        unitId: dto.unitId,
        condition,
        trackingMode: dto.trackingMode ?? 'QUANTITY',
        costPrice: dto.costPrice ?? 0,
        salePrice: dto.salePrice,
        taxRate,
        tradeInValue: condition === 'USED' ? (dto.tradeInValue ?? null) : null,
      },
      include: {
        category: { select: { id: true, name: true } },
        unit: { select: { id: true, code: true, name: true, allowsDecimals: true } },
      },
    });
  }

  async listProducts(actor: AuthenticatedUser, query: ListProductsQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.ProductWhereInput = {
      companyId,
      deletedAt: null,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.condition ? { condition: query.condition } : {}),
      ...(query.trackingMode ? { trackingMode: query.trackingMode } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.tradeInOnly
        ? { condition: 'USED', tradeInValue: { not: null }, isActive: true }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { sku: { contains: search } },
              { barcode: { contains: search } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { id: true, name: true } },
          unit: { select: { id: true, code: true, name: true, allowsDecimals: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOneProduct(actor: AuthenticatedUser, productId: number) {
    const companyId = this.requireCompanyId(actor);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, companyId, deletedAt: null },
      include: {
        category: { select: { id: true, name: true } },
        unit: { select: { id: true, code: true, name: true, allowsDecimals: true } },
      },
    });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    return product;
  }

  async updateProduct(actor: AuthenticatedUser, productId: number, dto: UpdateProductDto) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOneProduct(actor, productId);

    if (dto.categoryId !== undefined) {
      await this.ensureCategoryExists(companyId, dto.categoryId);
    }

    if (dto.unitId !== undefined) {
      const unit = await this.prisma.unit.findUnique({
        where: { id: dto.unitId },
        select: { id: true },
      });
      if (!unit) {
        throw new BadRequestException(`La unidad ${dto.unitId} no existe`);
      }
    }

    if (dto.trackingMode !== undefined && dto.trackingMode !== current.trackingMode) {
      const [unitsCount, movementsCount] = await Promise.all([
        this.prisma.inventoryUnit.count({ where: { companyId, productId } }),
        this.prisma.inventoryMovement.count({ where: { companyId, productId } }),
      ]);
      if (unitsCount > 0 || movementsCount > 0) {
        throw new BadRequestException(
          'No se puede cambiar el modo de rastreo de un producto con unidades o movimientos registrados',
        );
      }
    }

    const nextCondition = dto.condition ?? current.condition;
    if (dto.tradeInValue !== undefined && dto.tradeInValue !== null && nextCondition !== 'USED') {
      throw new BadRequestException(
        'Solo los productos con condición USED pueden tener valor de toma a cuenta (tradeInValue)',
      );
    }

    const nextTradeInValue =
      nextCondition === 'NEW'
        ? null
        : dto.tradeInValue !== undefined
          ? dto.tradeInValue
          : undefined;

    return this.prisma.product.update({
      where: { id: productId },
      data: {
        ...(dto.sku !== undefined ? { sku: dto.sku.trim().toUpperCase() } : {}),
        ...(dto.barcode !== undefined ? { barcode: dto.barcode?.trim() || null } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.unitId !== undefined ? { unitId: dto.unitId } : {}),
        ...(dto.condition !== undefined ? { condition: dto.condition } : {}),
        ...(dto.trackingMode !== undefined ? { trackingMode: dto.trackingMode } : {}),
        ...(dto.costPrice !== undefined ? { costPrice: dto.costPrice } : {}),
        ...(dto.salePrice !== undefined ? { salePrice: dto.salePrice } : {}),
        ...(dto.taxRate !== undefined ? { taxRate: dto.taxRate } : {}),
        ...(nextTradeInValue !== undefined ? { tradeInValue: nextTradeInValue } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
        unit: { select: { id: true, code: true, name: true, allowsDecimals: true } },
      },
    });
  }

  async removeProduct(actor: AuthenticatedUser, productId: number) {
    const companyId = this.requireCompanyId(actor);
    await this.findOneProduct(actor, productId);

    const [stockWithQty, activeUnits] = await Promise.all([
      this.prisma.stock.count({ where: { companyId, productId, quantity: { gt: 0 } } }),
      this.prisma.inventoryUnit.count({
        where: { companyId, productId, status: { in: ['IN_STOCK', 'IN_TRANSIT'] } },
      }),
    ]);

    if (stockWithQty > 0 || activeUnits > 0) {
      throw new BadRequestException(
        'No se puede eliminar el producto porque tiene existencias o unidades en tránsito',
      );
    }

    return this.prisma.product.update({
      where: { id: productId },
      data: { isActive: false, deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    });
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private async ensureCategoryExists(companyId: number, categoryId: number) {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, companyId, deletedAt: null },
      select: { id: true, parentId: true },
    });
    if (!category) {
      throw new NotFoundException(`Categoría ${categoryId} no encontrada`);
    }
    return category;
  }

  private async ensureNoCategoryCycle(
    companyId: number,
    categoryId: number,
    newParentId: number,
  ): Promise<void> {
    let currentId: number | null = newParentId;
    const visited = new Set<number>([categoryId]);

    while (currentId !== null) {
      if (visited.has(currentId)) {
        throw new BadRequestException('La categoría padre seleccionada genera una referencia circular');
      }
      visited.add(currentId);
      const node: { parentId: number | null } | null = await this.prisma.category.findFirst({
        where: { id: currentId, companyId, deletedAt: null },
        select: { parentId: true },
      });
      currentId = node?.parentId ?? null;
    }
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
