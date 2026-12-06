import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../shared/infrastructure/redis/redis.service.js';
import type { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import type { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

const USER_PUBLIC_SELECT = {
  id: true,
  companyId: true,
  branchId: true,
  companyRole: true,
  email: true,
  fullName: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, name: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async list(actor: AuthenticatedUser, query: ListUsersQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      companyId,
      deletedAt: null,
      ...(query.companyRole ? { companyRole: query.companyRole } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [{ fullName: { contains: search } }, { email: { contains: search } }],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [{ companyRole: 'asc' }, { fullName: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: USER_PUBLIC_SELECT,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(actor: AuthenticatedUser, userId: number) {
    const companyId = this.requireCompanyId(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, companyId, deletedAt: null },
      select: USER_PUBLIC_SELECT,
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    return user;
  }

  async update(actor: AuthenticatedUser, userId: number, dto: UpdateUserDto) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOne(actor, userId);

    const nextRole = dto.companyRole ?? current.companyRole;
    if (!nextRole) {
      throw new BadRequestException('El usuario no tiene un rol de compañía asignado');
    }

    if (current.companyRole === 'OWNER' && nextRole === 'EMPLOYEE' && current.status === 'ACTIVE') {
      await this.ensureNotLastActiveOwner(companyId, userId);
    }

    let nextBranchId: number | null;
    if (nextRole === 'OWNER') {
      nextBranchId = null;
    } else {
      nextBranchId = dto.branchId !== undefined ? dto.branchId : current.branchId;
      if (!nextBranchId) {
        throw new BadRequestException('Un empleado debe tener una sucursal asignada');
      }
      const branch = await this.prisma.branch.findFirst({
        where: { id: nextBranchId, companyId, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException('La sucursal indicada no existe o no está activa');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        companyRole: nextRole,
        branchId: nextBranchId,
      },
      select: USER_PUBLIC_SELECT,
    });

    const roleOrBranchChanged =
      nextRole !== current.companyRole || nextBranchId !== current.branchId;
    if (roleOrBranchChanged) {
      await this.redis.deleteUserSessions(userId);
    }

    return updated;
  }

  async updateStatus(actor: AuthenticatedUser, userId: number, dto: UpdateUserStatusDto) {
    const companyId = this.requireCompanyId(actor);
    const current = await this.findOne(actor, userId);

    if (dto.status === 'INACTIVE' && actor.userId === userId) {
      throw new BadRequestException('No puedes desactivar tu propia cuenta');
    }

    if (
      dto.status === 'INACTIVE' &&
      current.companyRole === 'OWNER' &&
      current.status === 'ACTIVE'
    ) {
      await this.ensureNotLastActiveOwner(companyId, userId);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: dto.status },
      select: USER_PUBLIC_SELECT,
    });

    if (dto.status === 'INACTIVE') {
      await this.redis.deleteUserSessions(userId);
    }

    return updated;
  }

  private async ensureNotLastActiveOwner(companyId: number, userId: number): Promise<void> {
    const otherActiveOwners = await this.prisma.user.count({
      where: {
        companyId,
        id: { not: userId },
        companyRole: 'OWNER',
        status: 'ACTIVE',
        deletedAt: null,
      },
    });
    if (otherActiveOwners === 0) {
      throw new BadRequestException('Debe existir al menos un OWNER activo en la compañía');
    }
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
