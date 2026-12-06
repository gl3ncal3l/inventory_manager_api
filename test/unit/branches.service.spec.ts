import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { BranchesService } from '../../src/modules/branches/branches.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('BranchesService', () => {
  const owner: AuthenticatedUser = {
    userId: 1,
    sessionId: 's1',
    email: 'owner@gt.com',
    platformRole: null,
    companyId: 1,
    companyRole: 'OWNER',
    branchId: null,
  };

  const employee: AuthenticatedUser = {
    userId: 2,
    sessionId: 's2',
    email: 'emp@gt.com',
    platformRole: null,
    companyId: 1,
    companyRole: 'EMPLOYEE',
    branchId: 10,
  };

  function setup() {
    const prisma = {
      branch: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      municipality: { findUnique: vi.fn() },
      user: { count: vi.fn() },
      stock: { count: vi.fn() },
      inventoryUnit: { count: vi.fn() },
    };
    return { service: new BranchesService(prisma as never), prisma };
  }

  it('prevents EMPLOYEE from viewing a different branch', async () => {
    const { service } = setup();
    await expect(service.findOne(employee, 99)).rejects.toThrow(ForbiddenException);
  });

  it('prevents deactivating the last active branch', async () => {
    const { service, prisma } = setup();
    prisma.branch.findFirst.mockResolvedValue({ id: 10, code: 'S01', isActive: true });
    prisma.branch.count.mockResolvedValue(0);

    await expect(service.update(owner, 10, { isActive: false })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('prevents deleting a branch with active employees', async () => {
    const { service, prisma } = setup();
    prisma.branch.findFirst.mockResolvedValue({ id: 10, code: 'S01', isActive: true });
    prisma.branch.count.mockResolvedValue(1);
    prisma.user.count.mockResolvedValue(2);
    prisma.stock.count.mockResolvedValue(0);
    prisma.inventoryUnit.count.mockResolvedValue(0);

    await expect(service.remove(owner, 10)).rejects.toThrow(BadRequestException);
  });
});
