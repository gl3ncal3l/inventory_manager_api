import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { SalesService } from '../../src/modules/sales/sales.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('SalesService', () => {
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
    branchId: 5,
  };

  function setup() {
    const tx = {
      company: { findUniqueOrThrow: vi.fn() },
      customer: { findFirst: vi.fn() },
      paymentMethod: { findMany: vi.fn() },
      sale: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
      saleItem: { create: vi.fn() },
      saleItemUnit: { create: vi.fn() },
      saleTradeIn: { create: vi.fn() },
      inventoryUnit: { findMany: vi.fn(), update: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    };
    const inventoryService = {
      ensureActiveBranch: vi.fn(),
      ensureActiveProduct: vi.fn(),
      nextFolio: vi.fn().mockResolvedValue('V-000001'),
      applyStockMovement: vi.fn(),
      createSerialUnits: vi.fn(),
    } as unknown as InventoryService;

    return { service: new SalesService(prisma as never, inventoryService), tx, inventoryService };
  }

  it('rejects trade-ins exceeding maxTradeInsPerSale', async () => {
    const { service, tx, inventoryService } = setup();
    tx.company.findUniqueOrThrow.mockResolvedValue({
      taxRegime: 'SMALL_TAXPAYER',
      pricesIncludeTax: true,
      maxTradeInsPerSale: 2,
    });
    tx.customer.findFirst.mockResolvedValue({ id: 10 });
    vi.mocked(inventoryService.ensureActiveProduct).mockResolvedValueOnce({
      id: 1,
      name: 'Batería Nueva',
      trackingMode: 'QUANTITY',
      salePrice: 1200,
      costPrice: 700,
      taxRate: 0.12,
    } as never);

    await expect(
      service.create(employee, {
        items: [{ productId: 1, quantity: 1 }],
        tradeIns: [{ productId: 99, quantity: 3 }],
        payments: [{ paymentMethodId: 1, amount: 750 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes GENERAL VAT 12% included and creates QR units for trade-ins', async () => {
    const { service, tx, inventoryService } = setup();
    tx.company.findUniqueOrThrow.mockResolvedValue({
      taxRegime: 'GENERAL',
      pricesIncludeTax: true,
      maxTradeInsPerSale: 5,
    });
    tx.customer.findFirst.mockResolvedValue({ id: 10 });
    vi.mocked(inventoryService.ensureActiveProduct)
      .mockResolvedValueOnce({
        id: 1,
        name: 'Batería Nueva',
        trackingMode: 'QUANTITY',
        salePrice: 1200,
        costPrice: 700,
        taxRate: 0.12,
      } as never)
      .mockResolvedValueOnce({
        id: 2,
        name: 'Batería Usada Auto',
        condition: 'USED',
        trackingMode: 'SERIAL',
        tradeInValue: 150,
      } as never);

    tx.paymentMethod.findMany.mockResolvedValue([{ id: 1 }]);
    tx.sale.create.mockResolvedValue({ id: 50, folio: 'V-000001', total: 900 });
    tx.saleItem.create.mockResolvedValue({ id: 500 });
    vi.mocked(inventoryService.createSerialUnits).mockResolvedValue([
      { id: 801, code: 'USD1-AAAA' },
      { id: 802, code: 'USD2-BBBB' },
    ] as never);
    tx.saleTradeIn.create.mockResolvedValue({ id: 901 });

    const result = await service.create(employee, {
      items: [{ productId: 1, quantity: 1 }],
      tradeIns: [{ productId: 2, quantity: 2 }],
      payments: [{ paymentMethodId: 1, amount: 900 }],
    });

    expect(result.generatedTradeInCodes[0].codes).toEqual(['USD1-AAAA', 'USD2-BBBB']);
    expect(tx.saleItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          discount: 300,
          taxableAmount: 803.57,
          taxAmount: 96.43,
          subtotal: 900,
        }),
      }),
    );
  });

  it('blocks sale cancellation when a received trade-in unit is no longer IN_STOCK', async () => {
    const { service, tx } = setup();
    tx.sale.findFirst.mockResolvedValue({
      id: 50,
      folio: 'V-000001',
      branchId: 5,
      status: 'COMPLETED',
      items: [],
      tradeIns: [
        {
          id: 901,
          unit: { id: 801, code: 'USD1-AAAA', status: 'SOLD', branchId: 5 },
        },
      ],
    });

    await expect(
      service.cancel(owner, 50, { reason: 'Error de cobro' }),
    ).rejects.toThrow(BadRequestException);
  });
});
