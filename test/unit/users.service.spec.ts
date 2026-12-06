import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { UsersService } from '../../src/modules/users/users.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { createMockRedisService } from '../mocks/infrastructure.mock.js';

describe('UsersService', () => {
  const owner: AuthenticatedUser = {
    userId: 1,
    sessionId: 's1',
    email: 'owner@gt.com',
    platformRole: null,
    companyId: 1,
    companyRole: 'OWNER',
    branchId: null,
  };

  function setup() {
    const prisma = {
      user: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
        update: vi.fn(),
      },
      branch: { findFirst: vi.fn() },
    };
    const redis = createMockRedisService();
    return { service: new UsersService(prisma as never, redis as never), prisma, redis };
  }

  it('prevents downgrading the last active OWNER', async () => {
    const { service, prisma } = setup();
    prisma.user.findFirst.mockResolvedValue({
      id: 1,
      companyRole: 'OWNER',
      branchId: null,
      status: 'ACTIVE',
    });
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.update(owner, 1, { companyRole: 'EMPLOYEE', branchId: 5 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents deactivating own account', async () => {
    const { service, prisma } = setup();
    prisma.user.findFirst.mockResolvedValue({
      id: 1,
      companyRole: 'OWNER',
      branchId: null,
      status: 'ACTIVE',
    });

    await expect(service.updateStatus(owner, 1, { status: 'INACTIVE' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('revokes Redis sessions when reassigning an employee branch', async () => {
    const { service, prisma, redis } = setup();
    prisma.user.findFirst.mockResolvedValue({
      id: 5,
      companyRole: 'EMPLOYEE',
      branchId: 10,
      status: 'ACTIVE',
    });
    prisma.branch.findFirst.mockResolvedValue({ id: 20 });
    prisma.user.update.mockResolvedValue({
      id: 5,
      companyRole: 'EMPLOYEE',
      branchId: 20,
    });

    await service.update(owner, 5, { branchId: 20 });

    expect(redis.deleteUserSessions).toHaveBeenCalledWith(5);
  });
});
