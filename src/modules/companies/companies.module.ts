import { Module } from '@nestjs/common';
import { InvitationsModule } from '../invitations/invitations.module.js';
import { AdminCompaniesController } from './admin-companies.controller.js';
import { CompaniesService } from './companies.service.js';
import { CompanySettingsController } from './company-settings.controller.js';

@Module({
  imports: [InvitationsModule],
  controllers: [AdminCompaniesController, CompanySettingsController],
  providers: [CompaniesService],
  exports: [CompaniesService],
})
export class CompaniesModule {}
