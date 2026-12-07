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
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import { ListTransfersQueryDto } from './dto/list-transfers-query.dto.js';
import { ReceiveTransferDto } from './dto/receive-transfer.dto.js';
import { ScanTransferUnitDto } from './dto/scan-transfer-unit.dto.js';
import { TransfersService } from './transfers.service.js';

@ApiTags('Transfers')
@ApiBearerAuth()
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @CompanyRoles('OWNER')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTransferDto) {
    return this.transfersService.create(user, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListTransfersQueryDto) {
    return this.transfersService.list(user, query);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.transfersService.findOne(user, id);
  }

  @CompanyRoles('OWNER')
  @Post(':id/ship')
  ship(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.transfersService.ship(user, id);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Post(':id/receive-scan')
  receiveScan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ScanTransferUnitDto,
  ) {
    return this.transfersService.receiveScan(user, id, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Post(':id/receive')
  receive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReceiveTransferDto,
  ) {
    return this.transfersService.receive(user, id, dto);
  }

  @CompanyRoles('OWNER')
  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.transfersService.cancel(user, id);
  }
}
