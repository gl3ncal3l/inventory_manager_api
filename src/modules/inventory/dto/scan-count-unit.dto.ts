import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ScanCountUnitDto {
  @IsString()
  @IsNotEmpty({ message: 'El código QR es requerido' })
  @MaxLength(32)
  code!: string;
}
