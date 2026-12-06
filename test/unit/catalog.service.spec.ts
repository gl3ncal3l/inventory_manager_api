import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CatalogService } from '../../src/modules/catalog/catalog.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('CatalogService', () => {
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
      unit: { findMany: vi.fn(), findUnique: vi.fn() },
      category: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      product: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      company: { findUniqueOrThrow: vi.fn() },
      inventoryUnit: { count: vi.fn() },
      inventoryMovement: { count: vi.fn() },
      stock: { count: vi.fn() },
    };
    return { service: new CatalogService(prisma as never), prisma };
  }

  it('rejects tradeInValue on NEW products', async () => {
    const { service } = setup();

    await expect(
      service.createProduct(owner, {
        sku: 'BAT-01',
        name: 'Batería Nueva',
        categoryId: 1,
        unitId: 1,
        condition: 'NEW',
        salePrice: 1200,
        tradeInValue: 150,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents circular category references', async () => {
    const { service, prisma } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce({ id: 2, parentId: 1 }) // target category 2
      .mockResolvedValueOnce({ id: 3, parentId: 2 }) // newParentId 3 exists
      .mockResolvedValueOnce({ parentId: 2 }); // parent of 3 is 2 -> cycle!

    await expect(service.updateCategory(owner, 2, { parentId: 3 })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('prevents changing trackingMode when product has inventory units or movements', async () => {
    const { service, prisma } = setup();
    prisma.product.findFirst.mockResolvedValue({
      id: 7,
      condition: 'NEW',
      trackingMode: 'SERIAL',
    });
    prisma.inventoryUnit.count.mockResolvedValue(3);
    prisma.inventoryMovement.count.mockResolvedValue(0);

    await expect(
      service.updateProduct(owner, 7, { trackingMode: 'QUANTITY' }),
    ).rejects.toThrow(BadRequestException);
  });
});
