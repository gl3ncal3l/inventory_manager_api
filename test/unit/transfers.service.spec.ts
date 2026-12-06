import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { TransfersService } from '../../src/modules/transfers/transfers.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('TransfersService', () => {
  const owner: AuthenticatedUser = {
    userId: 1,
    sessionId: 's1',
    email: 'owner@gt.com',
    platformRole: null,
    companyId: 1,
    companyRole: 'OWNER',
    branchId: null,
  };

  const wrongEmployee: AuthenticatedUser = {
    userId: 2,
    sessionId: 's2',
    email: 'emp@gt.com',
    platformRole: null,
    companyId: 1,
    companyRole: 'EMPLOYEE',
    branchId: 99,
  };

  function setup() {
    const tx = {
      inventoryTransfer: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
      inventoryTransferItem: { update: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
      inventoryTransfer: { findFirst: vi.fn() },
    };
    const inventoryService = {
      ensureActiveBranch: vi.fn(),
      ensureActiveProduct: vi.fn(),
      nextFolio: vi.fn().mockResolvedValue('T-000001'),
      applyStockMovement: vi.fn(),
    } as unknown as InventoryService;

    return { service: new TransfersService(prisma as never, inventoryService), prisma, tx };
  }

  it('rejects transfer when source and destination branches are the same', async () => {
    const { service } = setup();

    await expect(
      service.create(owner, {
        fromBranchId: 1,
        toBranchId: 1,
        items: [{ productId: 10, quantitySent: 1 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents EMPLOYEE from scanning transfer destined to a different branch', async () => {
    const { service, prisma } = setup();
    prisma.inventoryTransfer.findFirst.mockResolvedValue({
      id: 4,
      toBranchId: 2,
      status: 'IN_TRANSIT',
    });

    await expect(
      service.receiveScan(wrongEmployee, 4, { code: 'AAAA-BBBB' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires all SERIAL QR labels to be scanned before confirming transfer receipt', async () => {
    const { service, tx } = setup();
    tx.inventoryTransfer.findFirst.mockResolvedValue({
      id: 4,
      folio: 'T-000001',
      toBranchId: 2,
      status: 'IN_TRANSIT',
      items: [
        {
          id: 40,
          productId: 10,
          product: { trackingMode: 'SERIAL', name: 'Batería' },
          units: [{ unitId: 100, receivedAt: null, unit: { code: 'AAAA-BBBB' } }],
        },
      ],
    });

    await expect(service.receive(owner, 4, {})).rejects.toThrow(BadRequestException);
  });
});
