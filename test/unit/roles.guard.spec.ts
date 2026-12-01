import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { RolesGuard } from '../../src/shared/guards/roles.guard.js';

function createContext(user?: AuthenticatedUser): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  it('allows access when no role metadata is set', () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(undefined) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          userId: 1,
          sessionId: 's',
          email: 'e@t.gt',
          platformRole: null,
          companyId: 1,
          companyRole: 'EMPLOYEE',
          branchId: 2,
        }),
      ),
    ).toBe(true);
  });

  it('allows SUPER_ADMIN on @PlatformRoles("SUPER_ADMIN") routes', () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(['SUPER_ADMIN'])
        .mockReturnValueOnce(undefined),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          userId: 1,
          sessionId: 's',
          email: 'admin@t.gt',
          platformRole: 'SUPER_ADMIN',
          companyId: null,
          companyRole: null,
          branchId: null,
        }),
      ),
    ).toBe(true);
  });

  it('denies EMPLOYEE on @CompanyRoles("OWNER") routes', () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(undefined)
        .mockReturnValueOnce(['OWNER']),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          userId: 2,
          sessionId: 's2',
          email: 'emp@t.gt',
          platformRole: null,
          companyId: 1,
          companyRole: 'EMPLOYEE',
          branchId: 1,
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
