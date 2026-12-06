import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { CreateCustomerDto } from './dto/create-customer.dto.js';
import type { ListCustomersQueryDto } from './dto/list-customers-query.dto.js';
import type { UpdateCustomerDto } from './dto/update-customer.dto.js';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: AuthenticatedUser, dto: CreateCustomerDto) {
    const companyId = this.requireCompanyId(actor);
    const nit = dto.nit?.trim() || null;

    if (nit) {
      const existing = await this.prisma.customer.findUnique({
        where: { companyId_nit: { companyId, nit } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(`Ya existe un cliente con el NIT "${nit}"`);
      }
    }

    return this.prisma.customer.create({
      data: {
        companyId,
        name: dto.name.trim(),
        nit,
        email: dto.email?.trim().toLowerCase(),
        phone: dto.phone?.trim(),
        address: dto.address?.trim(),
      },
    });
  }

  async list(actor: AuthenticatedUser, query: ListCustomersQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.CustomerWhereInput = {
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
      this.prisma.customer.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, customerId: number) {
    const companyId = this.requireCompanyId(actor);
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
    });
    if (!customer) {
      throw new NotFoundException('Cliente no encontrado');
    }
    return customer;
  }

  async update(actor: AuthenticatedUser, customerId: number, dto: UpdateCustomerDto) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOne(actor, customerId);

    const nextNit = dto.nit !== undefined ? dto.nit?.trim() || null : undefined;
    if (nextNit && nextNit !== current.nit) {
      const duplicate = await this.prisma.customer.findUnique({
        where: { companyId_nit: { companyId, nit: nextNit } },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(`Ya existe un cliente con el NIT "${nextNit}"`);
      }
    }

    return this.prisma.customer.update({
      where: { id: customerId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(nextNit !== undefined ? { nit: nextNit } : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim().toLowerCase() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
        ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async remove(actor: AuthenticatedUser, customerId: number) {
    this.requireCompanyId(actor);
    const current = await this.findOne(actor, customerId);

    if (current.nit === 'CF') {
      throw new BadRequestException('No se puede eliminar el cliente genérico "Consumidor Final"');
    }

    return this.prisma.customer.update({
      where: { id: customerId },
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
