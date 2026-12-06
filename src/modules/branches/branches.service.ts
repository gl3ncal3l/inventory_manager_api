import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { CreateBranchDto } from './dto/create-branch.dto.js';
import type { UpdateBranchDto } from './dto/update-branch.dto.js';

@Injectable()
export class BranchesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: AuthenticatedUser, dto: CreateBranchDto) {
    const companyId = this.requireCompanyId(actor);
    const code = dto.code.trim().toUpperCase();

    const existing = await this.prisma.branch.findUnique({
      where: { companyId_code: { companyId, code } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Ya existe una sucursal con el código "${code}"`);
    }

    await this.ensureMunicipalityExists(dto.municipalityId);

    return this.prisma.branch.create({
      data: {
        companyId,
        code,
        name: dto.name.trim(),
        municipalityId: dto.municipalityId ?? null,
        zone: dto.zone?.trim(),
        address: dto.address?.trim(),
        phone: dto.phone?.trim(),
      },
      include: { municipality: { include: { department: true } } },
    });
  }

  async list(actor: AuthenticatedUser, isActive?: boolean) {
    const companyId = this.requireCompanyId(actor);

    if (actor.companyRole === 'EMPLOYEE') {
      if (!actor.branchId) return [];
      return this.prisma.branch.findMany({
        where: { id: actor.branchId, companyId, deletedAt: null },
        include: { municipality: { include: { department: true } } },
      });
    }

    return this.prisma.branch.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(isActive !== undefined ? { isActive } : {}),
      },
      orderBy: { code: 'asc' },
      include: {
        municipality: { include: { department: true } },
        _count: { select: { employees: true } },
      },
    });
  }

  async findOne(actor: AuthenticatedUser, branchId: number) {
    const companyId = this.requireCompanyId(actor);

    if (actor.companyRole === 'EMPLOYEE' && actor.branchId !== branchId) {
      throw new ForbiddenException('Solo puedes consultar tu sucursal asignada');
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, companyId, deletedAt: null },
      include: { municipality: { include: { department: true } } },
    });
    if (!branch) {
      throw new NotFoundException('Sucursal no encontrada');
    }
    return branch;
  }

  async update(actor: AuthenticatedUser, branchId: number, dto: UpdateBranchDto) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOne(actor, branchId);

    if (dto.code !== undefined) {
      const normalizedCode = dto.code.trim().toUpperCase();
      if (normalizedCode !== current.code) {
        const duplicate = await this.prisma.branch.findUnique({
          where: { companyId_code: { companyId, code: normalizedCode } },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(`Ya existe una sucursal con el código "${normalizedCode}"`);
        }
      }
    }

    if (dto.isActive === false && current.isActive) {
      await this.ensureNotLastActiveBranch(companyId, branchId);
    }

    await this.ensureMunicipalityExists(dto.municipalityId);

    return this.prisma.branch.update({
      where: { id: branchId },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.municipalityId !== undefined ? { municipalityId: dto.municipalityId } : {}),
        ...(dto.zone !== undefined ? { zone: dto.zone.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: { municipality: { include: { department: true } } },
    });
  }

  async remove(actor: AuthenticatedUser, branchId: number) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOne(actor, branchId);

    if (current.isActive) {
      await this.ensureNotLastActiveBranch(companyId, branchId);
    }

    const [activeEmployees, stockWithQty, activeUnits] = await Promise.all([
      this.prisma.user.count({
        where: { companyId, branchId, status: 'ACTIVE', deletedAt: null },
      }),
      this.prisma.stock.count({
        where: { companyId, branchId, quantity: { gt: 0 } },
      }),
      this.prisma.inventoryUnit.count({
        where: { companyId, branchId, status: { in: ['IN_STOCK', 'IN_TRANSIT'] } },
      }),
    ]);

    if (activeEmployees > 0) {
      throw new BadRequestException(
        'No se puede eliminar la sucursal porque tiene empleados activos asignados',
      );
    }
    if (stockWithQty > 0 || activeUnits > 0) {
      throw new BadRequestException(
        'No se puede eliminar la sucursal porque tiene inventario disponible o en tránsito',
      );
    }

    return this.prisma.branch.update({
      where: { id: branchId },
      data: { isActive: false, deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    });
  }

  private async ensureNotLastActiveBranch(companyId: number, branchId: number): Promise<void> {
    const otherActive = await this.prisma.branch.count({
      where: { companyId, id: { not: branchId }, isActive: true, deletedAt: null },
    });
    if (otherActive === 0) {
      throw new BadRequestException('No puedes desactivar ni eliminar la última sucursal activa');
    }
  }

  private async ensureMunicipalityExists(municipalityId?: number): Promise<void> {
    if (!municipalityId) return;
    const exists = await this.prisma.municipality.findUnique({
      where: { id: municipalityId },
      select: { id: true },
    });
    if (!exists) {
      throw new BadRequestException(`El municipio ${municipalityId} no existe`);
    }
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
