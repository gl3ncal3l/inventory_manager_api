import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ScanTransferUnitDto {
  @IsString()
  @IsNotEmpty({ message: 'El código QR es requerido' })
  @MaxLength(32)
  code!: string;
}
