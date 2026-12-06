import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CancelSaleDto {
  @IsString()
  @IsNotEmpty({ message: 'El motivo de cancelación es requerido' })
  @MaxLength(255)
  reason!: string;
}
