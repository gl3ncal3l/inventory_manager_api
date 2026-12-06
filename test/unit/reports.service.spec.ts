import { describe, expect, it, vi } from 'vitest';
import { ReportsService } from '../../src/modules/reports/reports.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';

describe('ReportsService', () => {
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
      sale: { findMany: vi.fn() },
      stock: { findMany: vi.fn() },
      saleTradeIn: { findMany: vi.fn() },
      saleItem: { findMany: vi.fn() },
      inventoryMovement: { groupBy: vi.fn() },
    };
    return { service: new ReportsService(prisma as never), prisma };
  }

  it('computes sales summary and gross profit', async () => {
    const { service, prisma } = setup();
    prisma.sale.findMany.mockResolvedValue([
      {
        userId: 2,
        user: { id: 2, fullName: 'Carlos' },
        subtotal: 1200,
        discount: 300,
        tradeInTotal: 300,
        tax: 0,
        total: 900,
        items: [{ quantity: 1, unitCost: 700 }],
      },
    ]);

    const summary = await service.salesSummary(owner, {});

    expect(summary.salesCount).toBe(1);
    expect(summary.netTotal).toBe(900);
    expect(summary.grossProfit).toBe(200);
    expect(summary.bySeller[0].fullName).toBe('Carlos');
  });

  it('filters low stock items where quantity <= minStock', async () => {
    const { service, prisma } = setup();
    prisma.stock.findMany.mockResolvedValue([
      {
        branch: { id: 1, code: 'S01', name: 'Central' },
        product: { id: 10, sku: 'BAT-1', name: 'Batería' },
        quantity: 2,
        minStock: 5,
      },
      {
        branch: { id: 1, code: 'S01', name: 'Central' },
        product: { id: 11, sku: 'BAT-2', name: 'Batería 2' },
        quantity: 10,
        minStock: 5,
      },
    ]);

    const low = await service.lowStock(owner, {});
    expect(low).toHaveLength(1);
    expect(low[0].shortage).toBe(3);
  });
});
