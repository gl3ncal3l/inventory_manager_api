import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('InventoryService', () => {
  const employee: AuthenticatedUser = {
    userId: 5,
    sessionId: 's5',
    email: 'emp@gt.com',
    platformRole: null,
    companyId: 1,
    companyRole: 'EMPLOYEE',
    branchId: 10,
  };

  function setup() {
    const tx = {
      companySequence: { update: vi.fn() },
      stock: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      inventoryMovement: { create: vi.fn() },
      inventoryUnit: { findMany: vi.fn(), update: vi.fn() },
      inventoryCount: { findFirst: vi.fn(), update: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
      inventoryCount: { findFirst: vi.fn() },
      inventoryUnit: { findMany: vi.fn() },
    };
    return { service: new InventoryService(prisma as never), prisma, tx };
  }

  it('generates formatted atomic folios from company_sequences', async () => {
    const { service, tx } = setup();
    tx.companySequence.update.mockResolvedValue({ prefix: 'C-', nextValue: 42 });

    const folio = await service.nextFolio(tx as never, 1, 'PURCHASE');
    expect(folio).toBe('C-000041');
  });

  it('throws BadRequestException when stock is insufficient for negative movement', async () => {
    const { service, tx } = setup();
    tx.stock.findUnique.mockResolvedValue({ quantity: 1 });
    tx.stock.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.applyStockMovement(tx as never, {
        companyId: 1,
        productId: 2,
        branchId: 10,
        userId: 1,
        type: 'SALE_OUT',
        quantityDelta: -3,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('hides expectedQty and reconciliation during OPEN count for EMPLOYEE (blind count)', async () => {
    const { service, prisma } = setup();
    prisma.inventoryCount.findFirst.mockResolvedValue({
      id: 3,
      companyId: 1,
      branchId: 10,
      status: 'OPEN',
      scans: [],
      items: [{ id: 1, productId: 5, expectedQty: 20, countedQty: 18 }],
    });

    const detail = await service.getCountDetail(employee, 3);

    expect(detail.reconciliation).toBeNull();
    expect(detail.items[0]).not.toHaveProperty('expectedQty');
  });
});
