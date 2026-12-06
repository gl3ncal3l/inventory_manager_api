import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsOptional, Min, ValidateNested } from 'class-validator';

export class ReceiveTransferItemDto {
  @IsInt()
  @Min(1)
  productId!: number;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  quantityReceived!: number;
}

export class ReceiveTransferDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferItemDto)
  items?: ReceiveTransferItemDto[];
}
