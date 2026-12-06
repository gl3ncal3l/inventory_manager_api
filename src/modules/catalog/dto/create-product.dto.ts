import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ProductCondition, TrackingMode } from '../../../generated/prisma/enums.js';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty({ message: 'El SKU es requerido' })
  @MaxLength(50)
  sku!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  barcode?: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre del producto es requerido' })
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  categoryId!: number;

  @IsInt()
  @Min(1)
  unitId!: number;

  @IsOptional()
  @IsEnum(ProductCondition)
  condition?: ProductCondition = 'NEW';

  @IsOptional()
  @IsEnum(TrackingMode)
  trackingMode?: TrackingMode = 'QUANTITY';

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  costPrice?: number = 0;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  salePrice!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  taxRate?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  tradeInValue?: number;
}
