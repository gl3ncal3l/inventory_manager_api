import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import { CompanyRoles } from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { ReportsQueryDto } from './dto/reports-query.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('Reports')
@ApiBearerAuth()
@CompanyRoles('OWNER')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('sales-summary')
  salesSummary(@CurrentUser() user: AuthenticatedUser, @Query() query: ReportsQueryDto) {
    return this.reportsService.salesSummary(user, query);
  }

  @Get('low-stock')
  lowStock(@CurrentUser() user: AuthenticatedUser, @Query() query: ReportsQueryDto) {
    return this.reportsService.lowStock(user, query);
  }

  @Get('trade-ins')
  tradeIns(@CurrentUser() user: AuthenticatedUser, @Query() query: ReportsQueryDto) {
    return this.reportsService.tradeIns(user, query);
  }

  @Get('kardex')
  kardexSummary(@CurrentUser() user: AuthenticatedUser, @Query() query: ReportsQueryDto) {
    return this.reportsService.kardexSummary(user, query);
  }
}
