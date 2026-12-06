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
import { BranchesModule } from '../../src/modules/branches/branches.module.js';
import { CatalogModule } from '../../src/modules/catalog/catalog.module.js';
import { LocationsModule } from '../../src/modules/locations/locations.module.js';
import { UsersModule } from '../../src/modules/users/users.module.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { AuthGuard } from '../../src/shared/guards/auth.guard.js';
import { RolesGuard } from '../../src/shared/guards/roles.guard.js';
import { AllExceptionsFilter } from '../../src/shared/infrastructure/filters/all-exceptions.filter.js';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../src/shared/infrastructure/redis/redis.service.js';
import { SharedModule } from '../../src/shared/shared.module.js';
import { createConfiguredTestApp, Test } from '../helpers/test-app.helper.js';

describe('Organization & Catalog (E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const sessions = new Map<string, AuthenticatedUser>();
  const mockRedis = {
    getSession: vi.fn(async (sid: string) => sessions.get(sid) ?? null),
    deleteUserSessions: vi.fn(),
  };

  const mockPrisma = {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    department: { findMany: vi.fn(), findUnique: vi.fn() },
    municipality: { findMany: vi.fn(), findUnique: vi.fn() },
    branch: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
    unit: { findMany: vi.fn(), findUnique: vi.fn() },
    category: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    product: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), count: vi.fn() },
    company: { findUniqueOrThrow: vi.fn() },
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
        LocationsModule,
        BranchesModule,
        UsersModule,
        CatalogModule,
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

  it('OWNER creates SERIAL and USED products while EMPLOYEE is restricted to read-only', async () => {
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

    mockPrisma.department.findMany.mockResolvedValueOnce([{ id: 1, code: '01', name: 'Guatemala' }]);
    await request(app.getHttpServer())
      .get('/locations/departments')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);

    mockPrisma.category.findFirst.mockResolvedValueOnce({ id: 2, parentId: null });
    mockPrisma.unit.findUnique.mockResolvedValueOnce({ id: 1 });
    mockPrisma.product.findUnique.mockResolvedValueOnce(null);
    mockPrisma.company.findUniqueOrThrow.mockResolvedValueOnce({ defaultTaxRate: 0.12 });
    mockPrisma.product.create.mockResolvedValueOnce({
      id: 100,
      sku: 'BAT-USD-AUTO',
      name: 'Batería Usada Auto',
      condition: 'USED',
      trackingMode: 'SERIAL',
      tradeInValue: '150.00',
    });

    const created = await request(app.getHttpServer())
      .post('/catalog/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        sku: 'BAT-USD-AUTO',
        name: 'Batería Usada Auto',
        categoryId: 2,
        unitId: 1,
        condition: 'USED',
        trackingMode: 'SERIAL',
        salePrice: 200,
        tradeInValue: 150,
      })
      .expect(201);

    expect(created.body.condition).toBe('USED');

    // EMPLOYEE no puede crear productos ni listar usuarios
    await request(app.getHttpServer())
      .post('/catalog/products')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        sku: 'X',
        name: 'X',
        categoryId: 2,
        unitId: 1,
        salePrice: 10,
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);
  });
});
