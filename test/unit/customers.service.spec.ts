import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CustomersService } from '../../src/modules/customers/customers.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('CustomersService', () => {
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
      customer: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };
    return { service: new CustomersService(prisma as never), prisma };
  }

  it('rejects duplicate NIT within same company', async () => {
    const { service, prisma } = setup();
    prisma.customer.findUnique.mockResolvedValue({ id: 5 });

    await expect(
      service.create(owner, { name: 'Taller López', nit: '123456-7' }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents deleting generic Consumidor Final (CF) customer', async () => {
    const { service, prisma } = setup();
    prisma.customer.findFirst.mockResolvedValue({ id: 1, name: 'Consumidor Final', nit: 'CF' });

    await expect(service.remove(owner, 1)).rejects.toThrow(BadRequestException);
  });
});
