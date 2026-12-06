import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { appConfig, type AppConfig } from '../../config/app.config.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CompanyRole } from '../../generated/prisma/enums.js';
import { EmailPort } from '../../shared/domain/ports/email.port.js';
import { HasherPort } from '../../shared/domain/ports/hasher.port.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import type { CreateInvitationDto } from './dto/create-invitation.dto.js';

const INVITATION_TTL_HOURS = 72;

export interface CreatedInvitationResult {
  id: number;
  email: string;
  role: CompanyRole;
  branchId: number | null;
  expiresAt: Date;
  rawToken: string;
  companyName: string;
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: HasherPort,
    private readonly emailPort: EmailPort,
    @Inject(appConfig.KEY) private readonly config: AppConfig,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreateInvitationDto) {
    const companyId = this.resolveTargetCompanyId(actor, dto.companyId);
    if (actor.platformRole === 'SUPER_ADMIN' && !actor.companyId && dto.role !== 'OWNER') {
      throw new ForbiddenException('El SUPER_ADMIN solo puede invitar usuarios con rol OWNER');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const company = await tx.company.findFirst({
        where: { id: companyId, deletedAt: null },
        select: { id: true, name: true, status: true },
      });
      if (!company) {
        throw new NotFoundException('Compañía no encontrada');
      }
      if (company.status !== 'ACTIVE') {
        throw new BadRequestException('No se pueden enviar invitaciones para una compañía suspendida');
      }

      return this.createInvitationInTransaction(tx, {
        companyId: company.id,
        companyName: company.name,
        email: dto.email,
        role: dto.role,
        branchId: dto.branchId ?? null,
        invitedById: actor.userId,
      });
    });

    await this.sendInvitationEmail(result);

    return {
      id: result.id,
      email: result.email,
      role: result.role,
      branchId: result.branchId,
      expiresAt: result.expiresAt,
    };
  }

  /**
   * Crea una invitación dentro de una transacción existente (usado también al
   * dar de alta una compañía nueva).
   */
  async createInvitationInTransaction(
    tx: Prisma.TransactionClient,
    params: {
      companyId: number;
      companyName: string;
      email: string;
      role: CompanyRole;
      branchId: number | null;
      invitedById: number;
    },
  ): Promise<CreatedInvitationResult> {
    const normalizedEmail = params.email.trim().toLowerCase();

    const existingUser = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException('Ya existe un usuario registrado con ese correo electrónico');
    }

    if (params.role === 'EMPLOYEE') {
      if (!params.branchId) {
        throw new BadRequestException('Un empleado debe asignarse a una sucursal');
      }
      const branch = await tx.branch.findFirst({
        where: {
          id: params.branchId,
          companyId: params.companyId,
          isActive: true,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException('La sucursal indicada no existe o no pertenece a la compañía');
      }
    } else if (params.branchId !== null) {
      throw new BadRequestException('Un OWNER no debe asignarse a una sucursal fija');
    }

    const now = new Date();
    await tx.companyInvitation.updateMany({
      where: {
        companyId: params.companyId,
        email: normalizedEmail,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

    const invitation = await tx.companyInvitation.create({
      data: {
        companyId: params.companyId,
        email: normalizedEmail,
        role: params.role,
        branchId: params.role === 'EMPLOYEE' ? params.branchId : null,
        tokenHash,
        invitedById: params.invitedById,
        expiresAt,
      },
    });

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      branchId: invitation.branchId,
      expiresAt: invitation.expiresAt,
      rawToken,
      companyName: params.companyName,
    };
  }

  async sendInvitationEmail(invitation: CreatedInvitationResult): Promise<void> {
    const acceptUrl = `${this.config.frontendUrl}/accept-invitation?token=${invitation.rawToken}`;
    const roleLabel = invitation.role === 'OWNER' ? 'Propietario (Owner)' : 'Empleado';

    await this.emailPort.send({
      to: [{ email: invitation.email }],
      subject: `Invitación a ${invitation.companyName}`,
      htmlContent: `
        <p>Has sido invitado a unirte a <strong>${invitation.companyName}</strong> como <strong>${roleLabel}</strong>.</p>
        <p>Este enlace es válido por ${INVITATION_TTL_HOURS} horas:</p>
        <p><a href="${acceptUrl}">Aceptar invitación</a></p>
      `,
      textContent: `Has sido invitado a ${invitation.companyName} como ${roleLabel}. Acepta en: ${acceptUrl}`,
    });
  }

  async list(actor: AuthenticatedUser, queryCompanyId?: number) {
    const companyId = this.resolveTargetCompanyId(actor, queryCompanyId);
    const invitations = await this.prisma.companyInvitation.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        role: true,
        branchId: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
      },
    });

    const now = new Date();
    return invitations.map((inv) => ({
      ...inv,
      status: this.computeStatus(inv, now),
    }));
  }

  async resend(actor: AuthenticatedUser, invitationId: number) {
    const existing = await this.findAccessibleInvitation(actor, invitationId);
    if (existing.acceptedAt) {
      throw new BadRequestException('La invitación ya fue aceptada');
    }
    if (existing.revokedAt) {
      throw new BadRequestException('La invitación fue revocada');
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

    const updated = await this.prisma.companyInvitation.update({
      where: { id: existing.id },
      data: { tokenHash, expiresAt },
      include: { company: { select: { name: true } } },
    });

    await this.sendInvitationEmail({
      id: updated.id,
      email: updated.email,
      role: updated.role,
      branchId: updated.branchId,
      expiresAt: updated.expiresAt,
      rawToken,
      companyName: updated.company.name,
    });

    return {
      id: updated.id,
      email: updated.email,
      expiresAt: updated.expiresAt,
    };
  }

  async revoke(actor: AuthenticatedUser, invitationId: number) {
    const existing = await this.findAccessibleInvitation(actor, invitationId);
    if (existing.acceptedAt) {
      throw new BadRequestException('No se puede revocar una invitación ya aceptada');
    }
    if (existing.revokedAt) {
      return { id: existing.id, revokedAt: existing.revokedAt };
    }

    const updated = await this.prisma.companyInvitation.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
      select: { id: true, revokedAt: true },
    });

    return updated;
  }

  async accept(dto: AcceptInvitationDto) {
    const tokenHash = this.hashToken(dto.token.trim());
    const invitation = await this.prisma.companyInvitation.findUnique({
      where: { tokenHash },
      include: {
        company: { select: { id: true, name: true, status: true, deletedAt: true } },
      },
    });

    if (!invitation) {
      throw new NotFoundException('Invitación no válida');
    }
    if (invitation.acceptedAt) {
      throw new BadRequestException('Esta invitación ya fue aceptada');
    }
    if (invitation.revokedAt) {
      throw new BadRequestException('Esta invitación fue revocada');
    }
    if (invitation.expiresAt <= new Date()) {
      throw new BadRequestException('La invitación ha expirado');
    }
    if (invitation.company.deletedAt || invitation.company.status !== 'ACTIVE') {
      throw new BadRequestException('La compañía no se encuentra activa');
    }

    const passwordHash = await this.hasher.hash(dto.password);

    const user = await this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { email: invitation.email },
        select: { id: true },
      });
      if (existingUser) {
        throw new ConflictException('Ya existe una cuenta registrada con este correo');
      }

      const createdUser = await tx.user.create({
        data: {
          companyId: invitation.companyId,
          branchId: invitation.branchId,
          companyRole: invitation.role,
          email: invitation.email,
          fullName: dto.fullName.trim(),
          passwordHash,
          status: 'ACTIVE',
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          companyId: true,
          companyRole: true,
          branchId: true,
        },
      });

      await tx.companyInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });

      return createdUser;
    });

    return {
      user,
      company: {
        id: invitation.company.id,
        name: invitation.company.name,
      },
    };
  }

  private resolveTargetCompanyId(actor: AuthenticatedUser, requestedCompanyId?: number): number {
    if (actor.companyId) {
      return actor.companyId;
    }
    if (actor.platformRole === 'SUPER_ADMIN' && requestedCompanyId) {
      return requestedCompanyId;
    }
    throw new BadRequestException('Se requiere el identificador de la compañía');
  }

  private async findAccessibleInvitation(actor: AuthenticatedUser, invitationId: number) {
    const invitation = await this.prisma.companyInvitation.findUnique({
      where: { id: invitationId },
    });
    if (!invitation) {
      throw new NotFoundException('Invitación no encontrada');
    }
    if (actor.platformRole !== 'SUPER_ADMIN' && invitation.companyId !== actor.companyId) {
      throw new ForbiddenException('No tienes acceso a esta invitación');
    }
    return invitation;
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private computeStatus(
    inv: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
    now: Date,
  ): 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED' {
    if (inv.acceptedAt) return 'ACCEPTED';
    if (inv.revokedAt) return 'REVOKED';
    if (inv.expiresAt <= now) return 'EXPIRED';
    return 'PENDING';
  }
}
