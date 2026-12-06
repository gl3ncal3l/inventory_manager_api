import { type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appConfig,
  authConfig,
  brevoConfig,
  redisConfig,
  validateEnv,
} from '../../src/config/index.js';
import { CustomersModule } from '../../src/modules/customers/customers.module.js';
import { InventoryModule } from '../../src/modules/inventory/inventory.module.js';
import { ReportsModule } from '../../src/modules/reports/reports.module.js';
import { SalesModule } from '../../src/modules/sales/sales.module.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { AuthGuard } from '../../src/shared/guards/auth.guard.js';
import { RolesGuard } from '../../src/shared/guards/roles.guard.js';
import { AllExceptionsFilter } from '../../src/shared/infrastructure/filters/all-exceptions.filter.js';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../src/shared/infrastructure/redis/redis.service.js';
import { SharedModule } from '../../src/shared/shared.module.js';
import { createConfiguredTestApp, Test } from '../helpers/test-app.helper.js';

describe('Sales, Trade-ins & Reports (E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const sessions = new Map<string, AuthenticatedUser>();
  const mockRedis = {
    getSession: vi.fn(async (sid: string) => sessions.get(sid) ?? null),
  };

  const tx = {
    branch: { findFirst: vi.fn() },
    company: { findUniqueOrThrow: vi.fn() },
    customer: { findFirst: vi.fn() },
    product: { findFirst: vi.fn() },
    paymentMethod: { findMany: vi.fn() },
    companySequence: { update: vi.fn() },
    sale: { create: vi.fn() },
    saleItem: { create: vi.fn() },
    saleItemUnit: { create: vi.fn() },
    saleTradeIn: { create: vi.fn() },
    inventoryUnit: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    stock: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    inventoryMovement: { create: vi.fn() },
  };

  const mockPrisma = {
    $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    sale: { findMany: vi.fn() },
    paymentMethod: { findMany: vi.fn() },
  };

  beforeAll(async () => {
    const builder = Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          validate: validateEnv,
          load: [appConfig, authConfig, redisConfig, brevoConfig],
        }),
        SharedModule,
        InventoryModule,
        CustomersModule,
        SalesModule,
        ReportsModule,
      ],
      providers: [
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis);

    app = await createConfiguredTestApp(builder);
    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  async function issueToken(user: AuthenticatedUser): Promise<string> {
    sessions.set(user.sessionId, user);
    return jwtService.signAsync({
      sub: user.userId,
      sid: user.sessionId,
      email: user.email,
      platformRole: user.platformRole,
      companyId: user.companyId,
      companyRole: user.companyRole,
      branchId: user.branchId,
    });
  }

  it('EMPLOYEE sells SERIAL battery with trade-in and cannot access reports or cancel sales', async () => {
    const ownerToken = await issueToken({
      userId: 1,
      sessionId: 'owner-sid',
      email: 'owner@baterias.gt',
      platformRole: null,
      companyId: 1,
      companyRole: 'OWNER',
      branchId: null,
    });

    const employeeToken = await issueToken({
      userId: 2,
      sessionId: 'emp-sid',
      email: 'emp@baterias.gt',
      platformRole: null,
      companyId: 1,
      companyRole: 'EMPLOYEE',
      branchId: 5,
    });

    tx.branch.findFirst.mockResolvedValueOnce({ id: 5, name: 'Central' });
    tx.company.findUniqueOrThrow.mockResolvedValueOnce({
      taxRegime: 'SMALL_TAXPAYER',
      pricesIncludeTax: true,
      maxTradeInsPerSale: 5,
    });
    tx.customer.findFirst.mockResolvedValueOnce({ id: 10 });
    tx.product.findFirst
      .mockResolvedValueOnce({
        id: 1,
        name: 'Batería LTH 12V',
        trackingMode: 'SERIAL',
        salePrice: 1200,
        costPrice: 750,
        taxRate: 0.12,
      })
      .mockResolvedValueOnce({
        id: 2,
        name: 'Batería Usada Auto',
        condition: 'USED',
        trackingMode: 'SERIAL',
        tradeInValue: 150,
      });

    tx.paymentMethod.findMany.mockResolvedValueOnce([{ id: 1 }]);
    tx.companySequence.update.mockResolvedValueOnce({ prefix: 'V-', nextValue: 2 });
    tx.sale.create.mockResolvedValueOnce({
      id: 30,
      folio: 'V-000001',
      total: 1050,
      tradeInTotal: 150,
    });
    tx.saleItem.create.mockResolvedValueOnce({ id: 300 });
    tx.inventoryUnit.findMany.mockResolvedValueOnce([
      { id: 700, code: 'NEW1-AAAA', unitCost: 750 },
    ]);
    tx.stock.findUnique.mockResolvedValue({ quantity: 5 });
    tx.stock.updateMany.mockResolvedValue({ count: 1 });
    tx.inventoryUnit.create.mockResolvedValueOnce({ id: 701, code: 'USD1-ZZZZ' });
    tx.saleTradeIn.create.mockResolvedValueOnce({ id: 400 });

    const saleRes = await request(app.getHttpServer())
      .post('/sales')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        items: [{ productId: 1, quantity: 1, unitIds: [700] }],
        tradeIns: [{ productId: 2, quantity: 1 }],
        payments: [{ paymentMethodId: 1, amount: 1050 }],
      })
      .expect(201);

    expect(saleRes.body.sale.folio).toBe('V-000001');
    expect(saleRes.body.generatedTradeInCodes[0].codes).toEqual(['USD1-ZZZZ']);

    // EMPLOYEE no puede acceder a reportes ni cancelar ventas
    await request(app.getHttpServer())
      .get('/reports/sales-summary')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/sales/30/cancel')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ reason: 'Intento' })
      .expect(403);

    // OWNER sí consulta reportes
    mockPrisma.sale.findMany.mockResolvedValueOnce([]);
    await request(app.getHttpServer())
      .get('/reports/sales-summary')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  });
});
