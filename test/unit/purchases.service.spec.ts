import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PurchasesService } from '../../src/modules/purchases/purchases.service.js';
import type { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('PurchasesService', () => {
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
    const tx = {
      supplier: { findFirst: vi.fn() },
      purchase: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
      product: { update: vi.fn() },
      inventoryUnit: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    };
    const inventoryService = {
      ensureActiveBranch: vi.fn(),
      ensureActiveProduct: vi.fn(),
      nextFolio: vi.fn().mockResolvedValue('C-000001'),
      createSerialUnits: vi.fn(),
      applyStockMovement: vi.fn(),
    } as unknown as InventoryService;

    return { service: new PurchasesService(prisma as never, inventoryService), tx, inventoryService };
  }

  it('requires integer quantity for SERIAL products', async () => {
    const { service, tx, inventoryService } = setup();
    tx.supplier.findFirst.mockResolvedValue({ id: 1 });
    vi.mocked(inventoryService.ensureActiveProduct).mockResolvedValue({
      id: 10,
      name: 'Batería LTH',
      trackingMode: 'SERIAL',
      taxRate: 0.12,
    } as never);

    await expect(
      service.create(owner, {
        supplierId: 1,
        branchId: 1,
        items: [{ productId: 10, quantity: 1.5, unitCost: 500 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates PENDING_LABEL units when receiving SERIAL purchase items', async () => {
    const { service, tx, inventoryService } = setup();
    tx.purchase.findFirst.mockResolvedValue({
      id: 5,
      folio: 'C-000005',
      branchId: 1,
      status: 'DRAFT',
      items: [
        {
          id: 50,
          productId: 10,
          quantity: 2,
          unitCost: 600,
          product: { id: 10, sku: 'BAT-1', name: 'Batería', trackingMode: 'SERIAL' },
        },
      ],
    });
    vi.mocked(inventoryService.createSerialUnits).mockResolvedValue([
      { id: 100, code: 'AAAA-BBBB' },
      { id: 101, code: 'CCCC-DDDD' },
    ] as never);
    tx.purchase.update.mockResolvedValue({ id: 5, status: 'RECEIVED' });

    const res = await service.receive(owner, 5);

    expect(res.generatedLabels[0].codes).toEqual(['AAAA-BBBB', 'CCCC-DDDD']);
    expect(inventoryService.applyStockMovement).not.toHaveBeenCalled();
  });

  it('handles duplicate QR label scan idempotently without duplicating stock', async () => {
    const { service, tx, inventoryService } = setup();
    tx.purchase.findFirst.mockResolvedValue({
      id: 5,
      folio: 'C-000005',
      status: 'RECEIVED',
      branchId: 1,
    });
    tx.inventoryUnit.findFirst.mockResolvedValue({
      id: 100,
      code: 'AAAA-BBBB',
      status: 'IN_STOCK',
    });

    const res = await service.scanLabel(owner, 5, { code: 'aaaa-bbbb' });

    expect(res.alreadyConfirmed).toBe(true);
    expect(inventoryService.applyStockMovement).not.toHaveBeenCalled();
  });
});
