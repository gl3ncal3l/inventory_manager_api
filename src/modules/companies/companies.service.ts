import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../shared/infrastructure/redis/redis.service.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import type { CreateCompanyDto } from './dto/create-company.dto.js';
import type {
  ListAuditLogsQueryDto,
  ListCompaniesQueryDto,
} from './dto/list-companies-query.dto.js';
import type { UpdateCompanySettingsDto } from './dto/update-company-settings.dto.js';
import type { UpdateCompanyStatusDto } from './dto/update-company-status.dto.js';
import type { UpdateCompanyDto } from './dto/update-company.dto.js';

@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly invitationsService: InvitationsService,
  ) {}

  async createCompany(actor: AuthenticatedUser, dto: CreateCompanyDto, ipAddress?: string) {
    const slug = this.normalizeSlug(dto.slug ?? dto.name);
    if (!slug) {
      throw new BadRequestException('No se pudo generar un slug válido para la compañía');
    }

    const { company, initialBranch, invitation } = await this.prisma.$transaction(async (tx) => {
      const existingSlug = await tx.company.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (existingSlug) {
        throw new ConflictException(`Ya existe una compañía con el slug "${slug}"`);
      }

      await this.ensureMunicipalityExists(tx, dto.municipalityId);
      await this.ensureMunicipalityExists(tx, dto.initialBranchMunicipalityId);

      const createdCompany = await tx.company.create({
        data: {
          name: dto.name.trim(),
          slug,
          legalName: dto.legalName?.trim(),
          nit: dto.nit?.trim(),
          email: dto.email?.trim().toLowerCase(),
          phone: dto.phone?.trim(),
          municipalityId: dto.municipalityId ?? null,
          zone: dto.zone?.trim(),
          address: dto.address?.trim(),
          taxRegime: dto.taxRegime ?? 'SMALL_TAXPAYER',
          pricesIncludeTax: dto.pricesIncludeTax ?? true,
          maxTradeInsPerSale: dto.maxTradeInsPerSale ?? 5,
          createdById: actor.userId,
        },
      });

      const branch = await tx.branch.create({
        data: {
          companyId: createdCompany.id,
          code: 'S01',
          name: dto.initialBranchName?.trim() || 'Sucursal Principal',
          municipalityId: dto.initialBranchMunicipalityId ?? dto.municipalityId ?? null,
          zone: dto.initialBranchZone?.trim() ?? dto.zone?.trim(),
          address: dto.initialBranchAddress?.trim() ?? dto.address?.trim(),
        },
      });

      await tx.companySequence.createMany({
        data: [
          { companyId: createdCompany.id, type: 'SALE', prefix: 'V-', nextValue: 1 },
          { companyId: createdCompany.id, type: 'PURCHASE', prefix: 'C-', nextValue: 1 },
          { companyId: createdCompany.id, type: 'TRANSFER', prefix: 'T-', nextValue: 1 },
        ],
      });

      await tx.customer.create({
        data: {
          companyId: createdCompany.id,
          name: 'Consumidor Final',
          nit: 'CF',
        },
      });

      await tx.category.create({
        data: {
          companyId: createdCompany.id,
          name: 'General',
        },
      });

      const ownerInvitation = await this.invitationsService.createInvitationInTransaction(tx, {
        companyId: createdCompany.id,
        companyName: createdCompany.name,
        email: dto.ownerEmail,
        role: 'OWNER',
        branchId: null,
        invitedById: actor.userId,
      });

      await tx.platformAuditLog.createMany({
        data: [
          {
            userId: actor.userId,
            action: 'COMPANY_CREATED',
            companyId: createdCompany.id,
            metadata: { name: createdCompany.name, slug: createdCompany.slug },
            ipAddress: ipAddress ?? null,
          },
          {
            userId: actor.userId,
            action: 'OWNER_INVITED',
            companyId: createdCompany.id,
            metadata: { email: ownerInvitation.email },
            ipAddress: ipAddress ?? null,
          },
        ],
      });

      return { company: createdCompany, initialBranch: branch, invitation: ownerInvitation };
    });

    await this.invitationsService.sendInvitationEmail(invitation);

    return {
      company,
      initialBranch,
      ownerInvitation: {
        id: invitation.id,
        email: invitation.email,
        expiresAt: invitation.expiresAt,
      },
    };
  }

  async listCompanies(query: ListCompaniesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.CompanyWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { slug: { contains: search } },
              { nit: { contains: search } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.company.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { branches: true, users: true } },
        },
      }),
      this.prisma.company.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getCompanyById(companyId: number) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      include: {
        municipality: { include: { department: true } },
        _count: { select: { branches: true, users: true } },
      },
    });
    if (!company) {
      throw new NotFoundException('Compañía no encontrada');
    }
    return company;
  }

  async updateCompany(
    actor: AuthenticatedUser,
    companyId: number,
    dto: UpdateCompanyDto,
    ipAddress?: string,
  ) {
    await this.getCompanyById(companyId);

    return this.prisma.$transaction(async (tx) => {
      await this.ensureMunicipalityExists(tx, dto.municipalityId);

      const updated = await tx.company.update({
        where: { id: companyId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.legalName !== undefined ? { legalName: dto.legalName.trim() } : {}),
          ...(dto.nit !== undefined ? { nit: dto.nit.trim() } : {}),
          ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
          ...(dto.municipalityId !== undefined ? { municipalityId: dto.municipalityId } : {}),
          ...(dto.zone !== undefined ? { zone: dto.zone.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        },
      });

      await tx.platformAuditLog.create({
        data: {
          userId: actor.userId,
          action: 'COMPANY_UPDATED',
          companyId,
          metadata: { fields: Object.keys(dto) },
          ipAddress: ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async updateStatus(
    actor: AuthenticatedUser,
    companyId: number,
    dto: UpdateCompanyStatusDto,
    ipAddress?: string,
  ) {
    const existing = await this.getCompanyById(companyId);
    if (existing.status === dto.status) {
      return existing;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const company = await tx.company.update({
        where: { id: companyId },
        data: { status: dto.status },
      });

      await tx.platformAuditLog.create({
        data: {
          userId: actor.userId,
          action: dto.status === 'SUSPENDED' ? 'COMPANY_SUSPENDED' : 'COMPANY_REACTIVATED',
          companyId,
          ipAddress: ipAddress ?? null,
        },
      });

      return company;
    });

    if (dto.status === 'SUSPENDED') {
      const companyUsers = await this.prisma.user.findMany({
        where: { companyId },
        select: { id: true },
      });
      await Promise.all(companyUsers.map((u) => this.redis.deleteUserSessions(u.id)));
    }

    return updated;
  }

  async listAuditLogs(query: ListAuditLogsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.PlatformAuditLogWhereInput = {
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.action ? { action: query.action } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.platformAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          company: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.platformAuditLog.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getOwnSettings(actor: AuthenticatedUser) {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return this.getCompanyById(actor.companyId);
  }

  async updateOwnSettings(actor: AuthenticatedUser, dto: UpdateCompanySettingsDto) {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }

    await this.ensureMunicipalityExists(this.prisma, dto.municipalityId);

    return this.prisma.company.update({
      where: { id: actor.companyId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.legalName !== undefined ? { legalName: dto.legalName.trim() } : {}),
        ...(dto.nit !== undefined ? { nit: dto.nit.trim() } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.municipalityId !== undefined ? { municipalityId: dto.municipalityId } : {}),
        ...(dto.zone !== undefined ? { zone: dto.zone.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
        ...(dto.taxRegime !== undefined ? { taxRegime: dto.taxRegime } : {}),
        ...(dto.pricesIncludeTax !== undefined ? { pricesIncludeTax: dto.pricesIncludeTax } : {}),
        ...(dto.maxTradeInsPerSale !== undefined
          ? { maxTradeInsPerSale: dto.maxTradeInsPerSale }
          : {}),
      },
    });
  }

  private async ensureMunicipalityExists(
    tx: Prisma.TransactionClient | PrismaService,
    municipalityId?: number,
  ): Promise<void> {
    if (!municipalityId) return;
    const municipality = await tx.municipality.findUnique({
      where: { id: municipalityId },
      select: { id: true },
    });
    if (!municipality) {
      throw new BadRequestException(`El municipio ${municipalityId} no existe`);
    }
  }

  private normalizeSlug(raw: string): string {
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100);
  }
}
