import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { InventoryUnitOrigin, InventoryUnitStatus } from '../../../generated/prisma/enums.js';

export class ListUnitsQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  branchId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  productId?: number;

  @IsOptional()
  @IsEnum(InventoryUnitStatus)
  status?: InventoryUnitStatus;

  @IsOptional()
  @IsEnum(InventoryUnitOrigin)
  origin?: InventoryUnitOrigin;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
