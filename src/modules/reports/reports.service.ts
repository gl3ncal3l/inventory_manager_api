import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { ReportsQueryDto } from './dto/reports-query.dto.js';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async salesSummary(actor: AuthenticatedUser, query: ReportsQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const dateRange = this.buildDateRange(query.from, query.to);

    const sales = await this.prisma.sale.findMany({
      where: {
        companyId,
        status: 'COMPLETED',
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(dateRange ? { createdAt: dateRange } : {}),
      },
      include: {
        user: { select: { id: true, fullName: true } },
        items: { select: { quantity: true, unitCost: true } },
      },
    });

    let grossSubtotal = 0;
    let totalDiscount = 0;
    let totalTradeIn = 0;
    let totalTax = 0;
    let netTotal = 0;
    let estimatedCost = 0;

    const bySellerMap = new Map<
      number,
      { userId: number; fullName: string; salesCount: number; total: number }
    >();

    for (const sale of sales) {
      const saleTotal = Number(sale.total);
      grossSubtotal = round2(grossSubtotal + Number(sale.subtotal));
      totalDiscount = round2(totalDiscount + Number(sale.discount));
      totalTradeIn = round2(totalTradeIn + Number(sale.tradeInTotal));
      totalTax = round2(totalTax + Number(sale.tax));
      netTotal = round2(netTotal + saleTotal);

      for (const item of sale.items) {
        estimatedCost = round2(estimatedCost + Number(item.quantity) * Number(item.unitCost));
      }

      const currentSeller = bySellerMap.get(sale.userId) ?? {
        userId: sale.userId,
        fullName: sale.user.fullName,
        salesCount: 0,
        total: 0,
      };
      currentSeller.salesCount += 1;
      currentSeller.total = round2(currentSeller.total + saleTotal);
      bySellerMap.set(sale.userId, currentSeller);
    }

    return {
      salesCount: sales.length,
      grossSubtotal,
      totalDiscount,
      totalTradeIn,
      totalTax,
      netTotal,
      estimatedCost,
      grossProfit: round2(netTotal - estimatedCost),
      bySeller: [...bySellerMap.values()],
    };
  }

  async lowStock(actor: AuthenticatedUser, query: ReportsQueryDto) {
    const companyId = this.requireCompanyId(actor);

    const rows = await this.prisma.stock.findMany({
      where: {
        companyId,
        minStock: { gt: 0 },
        ...(query.branchId ? { branchId: query.branchId } : {}),
        product: { isActive: true, deletedAt: null },
        branch: { isActive: true, deletedAt: null },
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        product: { select: { id: true, sku: true, name: true } },
      },
    });

    return rows
      .filter((r) => Number(r.quantity) <= Number(r.minStock))
      .map((r) => ({
        branch: r.branch,
        product: r.product,
        quantity: Number(r.quantity),
        minStock: Number(r.minStock),
        shortage: Number((Number(r.minStock) - Number(r.quantity)).toFixed(3)),
      }));
  }

  async tradeIns(actor: AuthenticatedUser, query: ReportsQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const dateRange = this.buildDateRange(query.from, query.to);

    const [received, currentStock, resales] = await Promise.all([
      this.prisma.saleTradeIn.findMany({
        where: {
          companyId,
          sale: {
            status: 'COMPLETED',
            ...(query.branchId ? { branchId: query.branchId } : {}),
            ...(dateRange ? { createdAt: dateRange } : {}),
          },
        },
        include: {
          product: { select: { id: true, sku: true, name: true } },
          sale: {
            select: {
              branchId: true,
              userId: true,
              branch: { select: { id: true, name: true } },
              user: { select: { id: true, fullName: true } },
            },
          },
        },
      }),
      this.prisma.stock.findMany({
        where: {
          companyId,
          ...(query.branchId ? { branchId: query.branchId } : {}),
          product: { condition: 'USED', deletedAt: null },
        },
        include: {
          branch: { select: { id: true, name: true } },
          product: { select: { id: true, sku: true, name: true } },
        },
      }),
      this.prisma.saleItem.findMany({
        where: {
          product: { companyId, condition: 'USED' },
          sale: {
            companyId,
            status: 'COMPLETED',
            ...(query.branchId ? { branchId: query.branchId } : {}),
            ...(dateRange ? { createdAt: dateRange } : {}),
          },
        },
        select: { quantity: true, unitCost: true, subtotal: true },
      }),
    ]);

    const receivedCount = received.reduce((sum, r) => sum + Number(r.quantity), 0);
    const totalCreditGranted = round2(received.reduce((sum, r) => sum + Number(r.totalValue), 0));

    let resaleRevenue = 0;
    let resaleCost = 0;
    for (const item of resales) {
      resaleRevenue = round2(resaleRevenue + Number(item.subtotal));
      resaleCost = round2(resaleCost + Number(item.quantity) * Number(item.unitCost));
    }

    return {
      receivedCount,
      totalCreditGranted,
      currentUsedStock: currentStock.map((s) => ({
        branch: s.branch,
        product: s.product,
        quantity: Number(s.quantity),
      })),
      resales: {
        revenue: resaleRevenue,
        cost: resaleCost,
        margin: round2(resaleRevenue - resaleCost),
      },
    };
  }

  async kardexSummary(actor: AuthenticatedUser, query: ReportsQueryDto) {
    const companyId = this.requireCompanyId(actor);
    const dateRange = this.buildDateRange(query.from, query.to);

    const grouped = await this.prisma.inventoryMovement.groupBy({
      by: ['type'],
      where: {
        companyId,
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.productId ? { productId: query.productId } : {}),
        ...(dateRange ? { createdAt: dateRange } : {}),
      },
      _count: { _all: true },
      _sum: { quantity: true },
    });

    return grouped.map((g) => ({
      type: g.type,
      movementsCount: g._count._all,
      totalQuantity: Number(g._sum.quantity ?? 0),
    }));
  }

  private buildDateRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
    if (!from && !to) return undefined;
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  private requireCompanyId(actor: AuthenticatedUser): number {
    if (!actor.companyId) {
      throw new BadRequestException('La sesión no está asociada a ninguna compañía');
    }
    return actor.companyId;
  }
}
