import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import { CompanyRoles } from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { CatalogService } from './catalog.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('units')
  listUnits() {
    return this.catalogService.listUnits();
  }

  // ─── Categorías ─────────────────────────────────────────────────────────

  @CompanyRoles('OWNER')
  @Post('categories')
  createCategory(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(user, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('categories')
  listCategories(
    @CurrentUser() user: AuthenticatedUser,
    @Query('isActive', new ParseBoolPipe({ optional: true })) isActive?: boolean,
  ) {
    return this.catalogService.listCategories(user, isActive);
  }

  @CompanyRoles('OWNER')
  @Patch('categories/:id')
  updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.catalogService.updateCategory(user, id, dto);
  }

  @CompanyRoles('OWNER')
  @Delete('categories/:id')
  removeCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.catalogService.removeCategory(user, id);
  }

  // ─── Productos ──────────────────────────────────────────────────────────

  @CompanyRoles('OWNER')
  @Post('products')
  createProduct(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) {
    return this.catalogService.createProduct(user, dto);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('products')
  listProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProductsQueryDto,
  ) {
    return this.catalogService.listProducts(user, query);
  }

  @CompanyRoles('OWNER', 'EMPLOYEE')
  @Get('products/:id')
  findOneProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.catalogService.findOneProduct(user, id);
  }

  @CompanyRoles('OWNER')
  @Patch('products/:id')
  updateProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ) {
    return this.catalogService.updateProduct(user, id, dto);
  }

  @CompanyRoles('OWNER')
  @Delete('products/:id')
  removeProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.catalogService.removeProduct(user, id);
  }
}
