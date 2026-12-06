import { IsInt, IsNumber, Min } from 'class-validator';

export class RecordCountItemDto {
  @IsInt()
  @Min(1)
  productId!: number;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  countedQty!: number;
}
