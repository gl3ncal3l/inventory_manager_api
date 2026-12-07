import { type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appConfig,
  authConfig,
  brevoConfig,
  redisConfig,
  validateEnv,
} from '../../src/config/index.js';
import { AuthModule } from '../../src/modules/auth/auth.module.js';
import { CompaniesModule } from '../../src/modules/companies/companies.module.js';
import { InvitationsModule } from '../../src/modules/invitations/invitations.module.js';
import { ProfileModule } from '../../src/modules/profile/profile.module.js';
import { EmailPort } from '../../src/shared/domain/ports/email.port.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { AuthGuard } from '../../src/shared/guards/auth.guard.js';
import { RolesGuard } from '../../src/shared/guards/roles.guard.js';
import { AllExceptionsFilter } from '../../src/shared/infrastructure/filters/all-exceptions.filter.js';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../src/shared/infrastructure/redis/redis.service.js';
import { SharedModule } from '../../src/shared/shared.module.js';
import { createConfiguredTestApp, Test } from '../helpers/test-app.helper.js';
import { createMockEmailPort } from '../mocks/infrastructure.mock.js';

describe('Auth, Companies & Invitations (E2E)', () => {
  let app: INestApplication;

  const sessions = new Map<string, AuthenticatedUser>();
  const mockRedis = {
    setSession: vi.fn(async (s: AuthenticatedUser) => {
      sessions.set(s.sessionId, s);
    }),
    getSession: vi.fn(async (sid: string) => sessions.get(sid) ?? null),
    deleteSession: vi.fn(async (sid: string) => {
      sessions.delete(sid);
    }),
    deleteUserSessions: vi.fn(async (userId: number) => {
      for (const [sid, s] of sessions.entries()) {
        if (s.userId === userId) sessions.delete(sid);
      }
    }),
  };

  const mockEmail = createMockEmailPort();

  const tx = {
    company: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    municipality: { findUnique: vi.fn() },
    branch: { create: vi.fn(), findFirst: vi.fn() },
    companySequence: { createMany: vi.fn() },
    customer: { create: vi.fn() },
    category: { create: vi.fn() },
    companyInvitation: { updateMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    user: { findUnique: vi.fn(), create: vi.fn() },
    platformAuditLog: { create: vi.fn(), createMany: vi.fn() },
  };

  const mockPrisma = {
    $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    user: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    company: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn() },
    municipality: { findUnique: vi.fn() },
    companyInvitation: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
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
        AuthModule,
        ProfileModule,
        CompaniesModule,
        InvitationsModule,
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
      .useValue(mockRedis)
      .overrideProvider(EmailPort)
      .useValue(mockEmail);

    app = await createConfiguredTestApp(builder);
  });

  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows SUPER_ADMIN login -> create company -> reject unauthenticated /company/settings', async () => {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.default.hash('SuperPass123!', 4);

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 1,
      email: 'super@platform.gt',
      passwordHash,
      platformRole: 'SUPER_ADMIN',
      companyId: null,
      companyRole: null,
      branchId: null,
      status: 'ACTIVE',
      deletedAt: null,
      company: null,
    });

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'super@platform.gt', password: 'SuperPass123!' })
      .expect(200);

    expect(loginRes.body.accessToken).toBeDefined();
    expect(loginRes.headers['set-cookie']).toBeDefined();

    const token = loginRes.body.accessToken as string;

    tx.company.findUnique.mockResolvedValueOnce(null);
    tx.company.create.mockResolvedValueOnce({
      id: 10,
      name: 'Baterías Express',
      slug: 'baterias-express',
      taxRegime: 'SMALL_TAXPAYER',
      maxTradeInsPerSale: 5,
    });
    tx.branch.create.mockResolvedValueOnce({ id: 100, code: 'S01', name: 'Central' });
    tx.user.findUnique.mockResolvedValueOnce(null);
    tx.companyInvitation.create.mockResolvedValueOnce({
      id: 200,
      email: 'owner@baterias.gt',
      role: 'OWNER',
      branchId: null,
      expiresAt: new Date(Date.now() + 72 * 3600_000),
    });

    const createRes = await request(app.getHttpServer())
      .post('/admin/companies')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Baterías Express',
        ownerEmail: 'owner@baterias.gt',
        initialBranchName: 'Central',
      })
      .expect(201);

    expect(createRes.body.company.slug).toBe('baterias-express');
    expect(mockEmail.send).toHaveBeenCalledTimes(1);

    // SUPER_ADMIN sin modo soporte no debe acceder a rutas exclusivas de OWNER
    await request(app.getHttpServer())
      .get('/company/settings')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('responds to CORS preflight from http://localhost:3873 with Allow-Origin and Credentials', async () => {
    const res = await request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', 'http://localhost:3873')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type,Authorization,X-Retry-After-Refresh')
      .expect(204);

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3873');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
