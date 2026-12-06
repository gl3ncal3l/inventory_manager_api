import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import {
    appConfig,
    authConfig,
    brevoConfig,
    redisConfig,
    validateEnv,
} from './config/index.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BranchesModule } from './modules/branches/branches.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CompaniesModule } from './modules/companies/companies.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { InvitationsModule } from './modules/invitations/invitations.module.js';
import { LocationsModule } from './modules/locations/locations.module.js';
import { ProfileModule } from './modules/profile/profile.module.js';
import { PurchasesModule } from './modules/purchases/purchases.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SalesModule } from './modules/sales/sales.module.js';
import { SuppliersModule } from './modules/suppliers/suppliers.module.js';
import { TransfersModule } from './modules/transfers/transfers.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { AuthGuard } from './shared/guards/auth.guard.js';
import { RolesGuard } from './shared/guards/roles.guard.js';
import { AllExceptionsFilter } from './shared/infrastructure/filters/all-exceptions.filter.js';
import { SharedModule } from './shared/shared.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            validate: validateEnv,
            load: [appConfig, authConfig, redisConfig, brevoConfig],
        }),
        // Distributed tracing, auto-correlated logs, request/job metrics, error
        // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com
        ObserveModule.forRoot({
            appKey: 'YOUR_APP_KEY',
            appSecret: 'YOUR_APP_SECRET',
            serviceId: 'inventory_manager_api',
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
    providers: [
        AppService,
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
    ],
})
export class AppModule { }
