import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { AuthConfig } from '../../src/config/auth.config.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { ACCESS_TOKEN_COOKIE, AuthGuard } from '../../src/shared/guards/auth.guard.js';
import { createMockRedisService } from '../mocks/infrastructure.mock.js';

function createContext(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('AuthGuard', () => {
  const config: AuthConfig = {
    jwtSecret: 'test-jwt-secret-key-at-least-32-chars',
    jwtExpiresIn: '15m',
    jwtRefreshSecret: 'test-refresh-secret-key-at-least-32-chars',
    jwtRefreshExpiresIn: '7d',
    cookieSecure: false,
    cipherKey: 'test-aes-cipher-key-at-least-32-chars',
  };

  it('allows routes decorated with @Public()', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(true) } as unknown as Reflector;
    const guard = new AuthGuard(
      reflector,
      {} as JwtService,
      createMockRedisService() as never,
      config,
    );

    await expect(guard.canActivate(createContext({ headers: {} }))).resolves.toBe(true);
  });

  it('rejects requests without token', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const guard = new AuthGuard(
      reflector,
      {} as JwtService,
      createMockRedisService() as never,
      config,
    );

    await expect(guard.canActivate(createContext({ headers: {}, cookies: {} }))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects when session is missing or revoked in Redis', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue({ sub: 1, sid: 'sid-1' }),
    } as unknown as JwtService;
    const redis = createMockRedisService();
    redis.getSession.mockResolvedValue(null);

    const guard = new AuthGuard(reflector, jwtService, redis as never, config);
    const req = { headers: { authorization: 'Bearer valid.jwt.token' } };

    await expect(guard.canActivate(createContext(req))).rejects.toThrow(UnauthorizedException);
  });

  it('attaches session user when cookie token and Redis session are valid', async () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) } as unknown as Reflector;
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue({ sub: 7, sid: 'sid-7' }),
    } as unknown as JwtService;
    const session: AuthenticatedUser = {
      userId: 7,
      sessionId: 'sid-7',
      email: 'owner@test.gt',
      platformRole: null,
      companyId: 3,
      companyRole: 'OWNER',
      branchId: null,
    };
    const redis = createMockRedisService();
    redis.getSession.mockResolvedValue(session);

    const guard = new AuthGuard(reflector, jwtService, redis as never, config);
    const req: Record<string, unknown> = {
      headers: {},
      cookies: { [ACCESS_TOKEN_COOKIE]: 'cookie.jwt.token' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.user).toEqual(session);
  });
});
