import { type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppController } from '../../src/app.controller.js';
import { AppService } from '../../src/app.service.js';
import {
  appConfig,
  authConfig,
  brevoConfig,
  redisConfig,
  validateEnv,
} from '../../src/config/index.js';
import { setupSwagger } from '../../src/config/swagger.setup.js';
import { AuthModule } from '../../src/modules/auth/auth.module.js';
import { BranchesModule } from '../../src/modules/branches/branches.module.js';
import { CatalogModule } from '../../src/modules/catalog/catalog.module.js';
import { CompaniesModule } from '../../src/modules/companies/companies.module.js';
import { CustomersModule } from '../../src/modules/customers/customers.module.js';
import { InventoryModule } from '../../src/modules/inventory/inventory.module.js';
import { InvitationsModule } from '../../src/modules/invitations/invitations.module.js';
import { LocationsModule } from '../../src/modules/locations/locations.module.js';
import { ProfileModule } from '../../src/modules/profile/profile.module.js';
import { PurchasesModule } from '../../src/modules/purchases/purchases.module.js';
import { ReportsModule } from '../../src/modules/reports/reports.module.js';
import { SalesModule } from '../../src/modules/sales/sales.module.js';
import { SuppliersModule } from '../../src/modules/suppliers/suppliers.module.js';
import { TransfersModule } from '../../src/modules/transfers/transfers.module.js';
import { UsersModule } from '../../src/modules/users/users.module.js';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service.js';
import { RedisService } from '../../src/shared/infrastructure/redis/redis.service.js';
import { SharedModule } from '../../src/shared/shared.module.js';
import { Test } from '../helpers/test-app.helper.js';
import { createMockRedisService } from '../mocks/infrastructure.mock.js';

describe('Swagger OpenAPI (E2E)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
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
        LocationsModule,
        BranchesModule,
        UsersModule,
        CatalogModule,
        SuppliersModule,
        InventoryModule,
        PurchasesModule,
        TransfersModule,
        CustomersModule,
        SalesModule,
        ReportsModule,
      ],
      controllers: [AppController],
      providers: [AppService],
    })
      .overrideProvider(PrismaService)
      .useValue({ $connect: vi.fn(), $disconnect: vi.fn() })
      .overrideProvider(RedisService)
      .useValue(createMockRedisService())
      .compile();

    app = moduleRef.createNestApplication();
    setupSwagger(app, 'docs');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves OpenAPI JSON document at /docs-json with all business tags', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').expect(200);

    expect(res.body.openapi).toBeDefined();
    expect(res.body.info.title).toBe('Inventory Manager API');
    expect(res.body.components.securitySchemes.bearer).toBeDefined();
    expect(res.body.paths['/auth/login']).toBeDefined();
    expect(res.body.paths['/sales']).toBeDefined();
    expect(res.body.paths['/purchases/{id}/scan-label']).toBeDefined();
  });
});
