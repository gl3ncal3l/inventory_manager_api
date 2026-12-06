import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export enum AdjustmentDirection {
  IN = 'IN',
  OUT = 'OUT',
}

export class CreateAdjustmentDto {
  @IsInt()
  @Min(1)
  branchId!: number;

  @IsInt()
  @Min(1)
  productId!: number;

  @IsEnum(AdjustmentDirection)
  direction!: AdjustmentDirection;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @Min(1, { each: true })
  unitIds?: number[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitCost?: number;

  @IsString()
  @IsNotEmpty({ message: 'La nota del ajuste es requerida' })
  @MaxLength(255)
  notes!: string;
}
