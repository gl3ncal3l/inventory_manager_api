import { IsEmail, IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { CompanyRole } from '../../../generated/prisma/enums.js';

export class CreateInvitationDto {
  @IsEmail({}, { message: 'El correo electrónico no es válido' })
  email!: string;

  @IsEnum(CompanyRole, { message: 'El rol debe ser OWNER o EMPLOYEE' })
  role!: CompanyRole;

  @IsOptional()
  @IsInt()
  @Min(1)
  companyId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  branchId?: number;
}
