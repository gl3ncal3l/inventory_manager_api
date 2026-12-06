import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { CompanyRole } from '../../../generated/prisma/enums.js';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullName?: string;

  @IsOptional()
  @IsEnum(CompanyRole, { message: 'El rol debe ser OWNER o EMPLOYEE' })
  companyRole?: CompanyRole;

  @IsOptional()
  @IsInt()
  @Min(1)
  branchId?: number | null;
}
