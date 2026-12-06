import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { TaxRegime } from '../../../generated/prisma/enums.js';

export class CreateCompanyDto {
  @IsString()
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  nit?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(150)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  municipalityId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  zone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @IsOptional()
  @IsEnum(TaxRegime)
  taxRegime?: TaxRegime;

  @IsOptional()
  @IsBoolean()
  pricesIncludeTax?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxTradeInsPerSale?: number;

  @IsEmail({}, { message: 'El correo del propietario (OWNER) no es válido' })
  ownerEmail!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  initialBranchName?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  initialBranchMunicipalityId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  initialBranchZone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  initialBranchAddress?: string;
}
