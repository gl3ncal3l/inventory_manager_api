import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { AuthConfig } from '../../src/config/auth.config.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import type { HasherPort } from '../../src/shared/domain/ports/hasher.port.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { createMockRedisService } from '../mocks/infrastructure.mock.js';

describe('AuthService', () => {
  const config: AuthConfig = {
    jwtSecret: 'test-jwt-secret-key-at-least-32-chars',
    jwtExpiresIn: '15m',
    jwtRefreshSecret: 'test-refresh-secret-key-at-least-32-chars',
    jwtRefreshExpiresIn: '7d',
    cookieSecure: false,
    cipherKey: 'test-aes-cipher-key-at-least-32-chars',
  };

  function setup() {
    const prisma = {
      user: { findUnique: vi.fn(), update: vi.fn() },
      company: { findFirst: vi.fn(), findUnique: vi.fn() },
      platformAuditLog: { create: vi.fn() },
    };
    const redis = createMockRedisService();
    const jwtService = {
      signAsync: vi.fn().mockResolvedValue('signed.jwt.token'),
      verifyAsync: vi.fn(),
    } as unknown as JwtService;
    const hasher: HasherPort = {
      hash: vi.fn().mockResolvedValue('hashed'),
      compare: vi.fn().mockResolvedValue(true),
    };

    const service = new AuthService(prisma as never, redis as never, jwtService, hasher, config);
    return { service, prisma, redis, jwtService, hasher };
  }

  it('logs in active user, stores session in Redis and returns tokens', async () => {
    const { service, prisma, redis } = setup();
    prisma.user.findUnique.mockResolvedValue({
      id: 1,
      email: 'owner@demo.gt',
      passwordHash: 'hash',
      platformRole: null,
      companyId: 10,
      companyRole: 'OWNER',
      branchId: null,
      status: 'ACTIVE',
      deletedAt: null,
      company: { id: 10, status: 'ACTIVE', deletedAt: null },
    });

    const result = await service.login({ email: 'Owner@Demo.gt', password: 'Password123' });

    expect(result.accessToken).toBe('signed.jwt.token');
    expect(result.refreshToken).toBe('signed.jwt.token');
    expect(result.user.companyId).toBe(10);
    expect(redis.setSession).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid password', async () => {
    const { service, prisma, hasher } = setup();
    prisma.user.findUnique.mockResolvedValue({
      id: 1,
      email: 'owner@demo.gt',
      passwordHash: 'hash',
      status: 'ACTIVE',
      deletedAt: null,
      company: null,
    });
    vi.mocked(hasher.compare).mockResolvedValue(false);

    await expect(
      service.login({ email: 'owner@demo.gt', password: 'wrong' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('forbids login when company is suspended', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({
      id: 2,
      email: 'emp@demo.gt',
      passwordHash: 'hash',
      status: 'ACTIVE',
      deletedAt: null,
      company: { id: 10, status: 'SUSPENDED', deletedAt: null },
    });

    await expect(
      service.login({ email: 'emp@demo.gt', password: 'Password123' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates an audited support session for SUPER_ADMIN', async () => {
    const { service, prisma, redis } = setup();
    prisma.company.findFirst.mockResolvedValue({ id: 5, name: 'Baterías GT', status: 'ACTIVE' });

    const actor: AuthenticatedUser = {
      userId: 1,
      sessionId: 'old-sid',
      email: 'super@platform.gt',
      platformRole: 'SUPER_ADMIN',
      companyId: null,
      companyRole: null,
      branchId: null,
    };

    const result = await service.enterSupportMode(actor, 5, '127.0.0.1');

    expect(prisma.platformAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SUPPORT_SESSION_STARTED',
          companyId: 5,
        }),
      }),
    );
    expect(redis.deleteSession).toHaveBeenCalledWith('old-sid', 1);
    expect(result.user.companyId).toBe(5);
    expect(result.user.actingAs).toBe('SUPPORT');
  });
});
