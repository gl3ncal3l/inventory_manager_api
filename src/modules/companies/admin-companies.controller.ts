import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import { PlatformRoles } from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { CompaniesService } from './companies.service.js';
import { CreateCompanyDto } from './dto/create-company.dto.js';
import {
  ListAuditLogsQueryDto,
  ListCompaniesQueryDto,
} from './dto/list-companies-query.dto.js';
import { UpdateCompanyStatusDto } from './dto/update-company-status.dto.js';
import { UpdateCompanyDto } from './dto/update-company.dto.js';

@ApiTags('Admin - Companies')
@ApiBearerAuth()
@PlatformRoles('SUPER_ADMIN')
@Controller('admin')
export class AdminCompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Post('companies')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCompanyDto,
    @Req() req: Request,
  ) {
    return this.companiesService.createCompany(user, dto, req.ip);
  }

  @Get('companies')
  list(@Query() query: ListCompaniesQueryDto) {
    return this.companiesService.listCompanies(query);
  }

  @Get('companies/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.companiesService.getCompanyById(id);
  }

  @Patch('companies/:id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCompanyDto,
    @Req() req: Request,
  ) {
    return this.companiesService.updateCompany(user, id, dto, req.ip);
  }

  @Patch('companies/:id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCompanyStatusDto,
    @Req() req: Request,
  ) {
    return this.companiesService.updateStatus(user, id, dto, req.ip);
  }

  @Get('audit-logs')
  listAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.companiesService.listAuditLogs(query);
  }
}
