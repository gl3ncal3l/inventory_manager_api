import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import { CompanyRoles } from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { CancelSaleDto } from './dto/cancel-sale.dto.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { ListSalesQueryDto } from './dto/list-sales-query.dto.js';
import { SalesService } from './sales.service.js';

@ApiTags('Sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('payment-methods')
  listPaymentMethods() {
    return this.salesService.listPaymentMethods();
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSaleDto) {
    return this.salesService.create(user, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListSalesQueryDto) {
    return this.salesService.list(user, query);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.salesService.findOne(user, id);
  }

  @CompanyRoles('OWNER')
  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelSaleDto,
  ) {
    return this.salesService.cancel(user, id, dto);
  }
}
