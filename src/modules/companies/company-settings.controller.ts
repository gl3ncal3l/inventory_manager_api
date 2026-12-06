import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import { CompanyRoles } from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { CompaniesService } from './companies.service.js';
import { UpdateCompanySettingsDto } from './dto/update-company-settings.dto.js';

@CompanyRoles('OWNER')
@Controller('company/settings')
export class CompanySettingsController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  getSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.companiesService.getOwnSettings(user);
  }

  @Patch()
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCompanySettingsDto,
  ) {
    return this.companiesService.updateOwnSettings(user, dto);
  }
}
