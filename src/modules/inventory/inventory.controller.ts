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
import { CloseCountDto } from './dto/close-count.dto.js';
import { CreateAdjustmentDto } from './dto/create-adjustment.dto.js';
import { CreateCountDto } from './dto/create-count.dto.js';
import { InitialLoadDto } from './dto/initial-load.dto.js';
import { ListMovementsQueryDto } from './dto/list-movements-query.dto.js';
import { ListStockQueryDto } from './dto/list-stock-query.dto.js';
import { ListUnitsQueryDto } from './dto/list-units-query.dto.js';
import { RecordCountItemDto } from './dto/record-count-item.dto.js';
import { ScanCountUnitDto } from './dto/scan-count-unit.dto.js';
import { InventoryService } from './inventory.service.js';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('stock')
  listStock(@CurrentUser() user: AuthenticatedUser, @Query() query: ListStockQueryDto) {
    return this.inventoryService.listStock(user, query);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('units')
  listUnits(@CurrentUser() user: AuthenticatedUser, @Query() query: ListUnitsQueryDto) {
    return this.inventoryService.listUnits(user, query);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('units/:code')
  findUnitByCode(@CurrentUser() user: AuthenticatedUser, @Param('code') code: string) {
    return this.inventoryService.findUnitByCode(user, code);
  }

  @CompanyRoles('OWNER')
  @Post('initial-load')
  initialLoad(@CurrentUser() user: AuthenticatedUser, @Body() dto: InitialLoadDto) {
    return this.inventoryService.initialLoad(user, dto);
  }

  @CompanyRoles('OWNER')
  @Post('adjustments')
  createAdjustment(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAdjustmentDto) {
    return this.inventoryService.createAdjustment(user, dto);
  }

  @CompanyRoles('OWNER')
  @Get('movements')
  listMovements(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMovementsQueryDto) {
    return this.inventoryService.listMovements(user, query);
  }

  @CompanyRoles('OWNER')
  @Get('reconciliation')
  reconciliation(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId', new ParseIntPipe({ optional: true })) branchId?: number,
  ) {
    return this.inventoryService.reconciliation(user, branchId);
  }

  // ─── Conteos físicos ciegos ──────────────────────────────────────────────

  @CompanyRoles('OWNER')
  @Post('counts')
  createCount(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCountDto) {
    return this.inventoryService.createCount(user, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('counts')
  listCounts(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId', new ParseIntPipe({ optional: true })) branchId?: number,
  ) {
    return this.inventoryService.listCounts(user, branchId);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('counts/:id')
  getCountDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventoryService.getCountDetail(user, id);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Post('counts/:id/scan')
  scanCountUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ScanCountUnitDto,
  ) {
    return this.inventoryService.scanCountUnit(user, id, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Post('counts/:id/items')
  recordCountItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RecordCountItemDto,
  ) {
    return this.inventoryService.recordCountItem(user, id, dto);
  }

  @CompanyRoles('OWNER')
  @Post('counts/:id/close')
  closeCount(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CloseCountDto,
  ) {
    return this.inventoryService.closeCount(user, id, dto);
  }

  @CompanyRoles('OWNER')
  @Post('counts/:id/cancel')
  cancelCount(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventoryService.cancelCount(user, id);
  }
}
