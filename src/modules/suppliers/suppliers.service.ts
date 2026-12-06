import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { CreateSupplierDto } from './dto/create-supplier.dto.js';
import type { ListSuppliersQueryDto } from './dto/list-suppliers-query.dto.js';
import type { UpdateSupplierDto } from './dto/update-supplier.dto.js';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: AuthenticatedUser, dto: CreateSupplierDto) {
    const companyId = this.requireCompanyId(actor);
    const nit = dto.nit?.trim() || null;

    if (nit) {
      const existing = await this.prisma.supplier.findUnique({
        where: { companyId_nit: { companyId, nit } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(`Ya existe un proveedor con el NIT "${nit}"`);
      }
    }

    return this.prisma.supplier.create({
      data: {
        companyId,
        name: dto.name.trim(),
        nit,
        contactName: dto.contactName?.trim(),
        email: dto.email?.trim().toLowerCase(),
        phone: dto.phone?.trim(),
        address: dto.address?.trim(),
      },
    });
  }

  async list(actor: AuthenticatedUser, query: ListSuppliersQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.SupplierWhereInput = {
      companyId,
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [{ name: { contains: search } }, { nit: { contains: search } }],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.supplier.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, supplierId: number) {
    const companyId = this.requireCompanyId(actor);
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, companyId, deletedAt: null },
    });
    if (!supplier) {
      throw new NotFoundException('Proveedor no encontrado');
    }
    return supplier;
  }

  async update(actor: AuthenticatedUser, supplierId: number, dto: UpdateSupplierDto) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOne(actor, supplierId);

    const nextNit = dto.nit !== undefined ? dto.nit?.trim() || null : undefined;
    if (nextNit && nextNit !== current.nit) {
      const duplicate = await this.prisma.supplier.findUnique({
        where: { companyId_nit: { companyId, nit: nextNit } },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(`Ya existe un proveedor con el NIT "${nextNit}"`);
      }
    }

    return this.prisma.supplier.update({
      where: { id: supplierId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(nextNit !== undefined ? { nit: nextNit } : {}),
        ...(dto.contactName !== undefined ? { contactName: dto.contactName?.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim().toLowerCase() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
        ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async remove(actor: AuthenticatedUser, supplierId: number) {
    const companyId = this.requireCompanyId(actor);
    await this.findOne(actor, supplierId);

    const draftPurchases = await this.prisma.purchase.count({
      where: { companyId, supplierId, status: 'DRAFT' },
    });
    if (draftPurchases > 0) {
      throw new BadRequestException(
        'No se puede eliminar el proveedor porque tiene compras en borrador',
      );
    }

    return this.prisma.supplier.update({
      where: { id: supplierId },
      data: { isActive: false, deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    });
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
