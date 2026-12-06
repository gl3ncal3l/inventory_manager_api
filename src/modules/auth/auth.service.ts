import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { authConfig, type AuthConfig } from '../../config/auth.config.js';
import { HasherPort } from '../../shared/domain/ports/hasher.port.js';
import type { AuthenticatedUser, JwtPayload } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../shared/infrastructure/redis/redis.service.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { LoginDto } from './dto/login.dto.js';

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jwtService: JwtService,
    private readonly hasher: HasherPort,
    @Inject(authConfig.KEY) private readonly config: AuthConfig,
  ) {}

  async login(dto: LoginDto): Promise<AuthTokensResponse> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        company: { select: { id: true, status: true, deletedAt: true } },
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordMatches = await this.hasher.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Tu cuenta se encuentra inactiva');
    }

    if (user.company && (user.company.deletedAt || user.company.status !== 'ACTIVE')) {
      throw new ForbiddenException('La compañía se encuentra suspendida');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const session: AuthenticatedUser = {
      userId: user.id,
      sessionId: randomUUID(),
      email: user.email,
      platformRole: user.platformRole,
      companyId: user.companyId,
      companyRole: user.companyRole,
      branchId: user.branchId,
    };

    return this.issueSessionTokens(session);
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AuthTokensResponse> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token requerido');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(rawRefreshToken, {
        secret: this.config.jwtRefreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Refresh token inválido o expirado');
    }

    const currentSession = await this.redis.getSession(payload.sid);
    if (!currentSession || currentSession.userId !== payload.sub) {
      throw new UnauthorizedException('Sesión expirada o revocada');
    }

    await this.redis.deleteSession(currentSession.sessionId, currentSession.userId);

    const rotatedSession: AuthenticatedUser = {
      ...currentSession,
      sessionId: randomUUID(),
    };

    return this.issueSessionTokens(rotatedSession);
  }

  async logout(user: AuthenticatedUser): Promise<void> {
    await this.redis.deleteSession(user.sessionId, user.userId);
  }

  async me(actor: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        platformRole: true,
        companyRole: true,
        status: true,
        lastLoginAt: true,
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const company = actor.companyId
      ? await this.prisma.company.findUnique({
          where: { id: actor.companyId },
          select: {
            id: true,
            name: true,
            slug: true,
            taxRegime: true,
            currency: true,
            status: true,
          },
        })
      : null;

    return {
      ...user,
      company,
      actingAs: actor.actingAs ?? null,
    };
  }

  async changePassword(actor: AuthenticatedUser, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { id: true, passwordHash: true },
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const matches = await this.hasher.compare(dto.currentPassword, user.passwordHash);
    if (!matches) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    const newHash = await this.hasher.hash(dto.newPassword);
    await this.prisma.user.update({
      where: { id: actor.userId },
      data: { passwordHash: newHash },
    });

    await this.redis.deleteUserSessions(actor.userId);
  }

  async enterSupportMode(
    actor: AuthenticatedUser,
    companyId: number,
    ipAddress?: string,
  ): Promise<AuthTokensResponse> {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true, name: true, status: true },
    });
    if (!company) {
      throw new NotFoundException('Compañía no encontrada');
    }
    if (company.status !== 'ACTIVE') {
      throw new BadRequestException('No se puede iniciar soporte en una compañía suspendida');
    }

    await this.prisma.platformAuditLog.create({
      data: {
        userId: actor.userId,
        action: 'SUPPORT_SESSION_STARTED',
        companyId: company.id,
        metadata: { companyName: company.name },
        ipAddress: ipAddress ?? null,
      },
    });

    await this.redis.deleteSession(actor.sessionId, actor.userId);

    const supportSession: AuthenticatedUser = {
      userId: actor.userId,
      sessionId: randomUUID(),
      email: actor.email,
      platformRole: 'SUPER_ADMIN',
      companyId: company.id,
      companyRole: 'OWNER',
      branchId: null,
      actingAs: 'SUPPORT',
    };

    return this.issueSessionTokens(supportSession);
  }

  async exitSupportMode(actor: AuthenticatedUser): Promise<AuthTokensResponse> {
    await this.redis.deleteSession(actor.sessionId, actor.userId);

    const baseSession: AuthenticatedUser = {
      userId: actor.userId,
      sessionId: randomUUID(),
      email: actor.email,
      platformRole: 'SUPER_ADMIN',
      companyId: null,
      companyRole: null,
      branchId: null,
    };

    return this.issueSessionTokens(baseSession);
  }

  getRefreshTtlSeconds(): number {
    return this.parseDurationSeconds(this.config.jwtRefreshExpiresIn);
  }

  getAccessTtlSeconds(): number {
    return this.parseDurationSeconds(this.config.jwtExpiresIn);
  }

  private async issueSessionTokens(session: AuthenticatedUser): Promise<AuthTokensResponse> {
    const payload: JwtPayload = {
      sub: session.userId,
      sid: session.sessionId,
      email: session.email,
      platformRole: session.platformRole,
      companyId: session.companyId,
      companyRole: session.companyRole,
      branchId: session.branchId,
      ...(session.actingAs ? { actingAs: session.actingAs } : {}),
    };

    const refreshTtlSeconds = this.getRefreshTtlSeconds();
    await this.redis.setSession(session, refreshTtlSeconds);

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.config.jwtSecret,
        expiresIn: this.config.jwtExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
      }),
      this.jwtService.signAsync(payload, {
        secret: this.config.jwtRefreshSecret,
        expiresIn: this.config.jwtRefreshExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
      }),
    ]);

    return { accessToken, refreshToken, user: session };
  }

  private parseDurationSeconds(expr: string): number {
    const match = /^(\d+)([smhd])$/i.exec(expr.trim());
    if (!match) return 7 * 24 * 60 * 60;
    const value = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };
    return value * (multipliers[unit] ?? 86400);
  }
}
