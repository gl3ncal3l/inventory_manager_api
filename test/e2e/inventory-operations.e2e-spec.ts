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
import { InventoryModule } from '../../src/modules/inventory/inventory.module.js';
import { PurchasesModule } from '../../src/modules/purchases/purchases.module.js';
import { SuppliersModule } from '../../src/modules/suppliers/suppliers.module.js';
import { TransfersModule } from '../../src/modules/transfers/transfers.module.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { AuthGuard } from '../../src/shared/guards/auth.guard.js';
import { RolesGuard } from '../../src/shared/guards/roles.guard.js';
import { AllExceptionsFilter } from '../../src/shared/infrastructure/filters/all-exceptions.filter.js';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../src/shared/infrastructure/redis/redis.service.js';
import { SharedModule } from '../../src/shared/shared.module.js';
import { createConfiguredTestApp, Test } from '../helpers/test-app.helper.js';

describe('Inventory, Purchases & Transfers (E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const sessions = new Map<string, AuthenticatedUser>();
  const mockRedis = {
    getSession: vi.fn(async (sid: string) => sessions.get(sid) ?? null),
  };

  const tx = {
    supplier: { findFirst: vi.fn() },
    branch: { findFirst: vi.fn() },
    product: { findFirst: vi.fn(), update: vi.fn() },
    companySequence: { update: vi.fn() },
    purchase: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    inventoryUnit: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    stock: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    inventoryMovement: { create: vi.fn() },
  };

  const mockPrisma = {
    $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    supplier: { findUnique: vi.fn(), create: vi.fn() },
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
        SuppliersModule,
        InventoryModule,
        PurchasesModule,
        TransfersModule,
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

  it('OWNER scans purchase QR label idempotently; EMPLOYEE cannot create purchases or adjust stock', async () => {
    const ownerToken = await issueToken({
      userId: 10,
      sessionId: 'owner-sid',
      email: 'owner@baterias.gt',
      platformRole: null,
      companyId: 1,
      companyRole: 'OWNER',
      branchId: null,
    });

    const employeeToken = await issueToken({
      userId: 20,
      sessionId: 'emp-sid',
      email: 'emp@baterias.gt',
      platformRole: null,
      companyId: 1,
      companyRole: 'EMPLOYEE',
      branchId: 5,
    });

    // Primer escaneo: PENDING_LABEL -> IN_STOCK
    tx.purchase.findFirst.mockResolvedValueOnce({
      id: 7,
      folio: 'C-000001',
      status: 'RECEIVED',
      branchId: 1,
    });
    tx.inventoryUnit.findFirst.mockResolvedValueOnce({
      id: 90,
      productId: 4,
      code: 'ABCD-EFGH',
      status: 'PENDING_LABEL',
      unitCost: 500,
    });
    tx.inventoryUnit.update.mockResolvedValueOnce({
      id: 90,
      code: 'ABCD-EFGH',
      status: 'IN_STOCK',
    });
    tx.stock.findUnique.mockResolvedValueOnce(null);
    tx.stock.create.mockResolvedValueOnce({ quantity: 1 });
    tx.inventoryMovement.create.mockResolvedValueOnce({ id: 1 });

    const firstScan = await request(app.getHttpServer())
      .post('/purchases/7/scan-label')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ code: 'ABCD-EFGH' })
      .expect(201);

    expect(firstScan.body.alreadyConfirmed).toBe(false);

    // Segundo escaneo del mismo QR: idempotente
    tx.purchase.findFirst.mockResolvedValueOnce({
      id: 7,
      folio: 'C-000001',
      status: 'RECEIVED',
      branchId: 1,
    });
    tx.inventoryUnit.findFirst.mockResolvedValueOnce({
      id: 90,
      productId: 4,
      code: 'ABCD-EFGH',
      status: 'IN_STOCK',
      unitCost: 500,
    });

    const secondScan = await request(app.getHttpServer())
      .post('/purchases/7/scan-label')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ code: 'ABCD-EFGH' })
      .expect(201);

    expect(secondScan.body.alreadyConfirmed).toBe(true);

    // EMPLOYEE no puede crear compras ni ajustar inventario
    await request(app.getHttpServer())
      .post('/purchases')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        supplierId: 1,
        branchId: 5,
        items: [{ productId: 4, quantity: 1, unitCost: 500 }],
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/inventory/adjustments')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        branchId: 5,
        productId: 4,
        direction: 'IN',
        quantity: 1,
        notes: 'Intento no autorizado',
      })
      .expect(403);
  });
});
