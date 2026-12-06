import { IsEnum } from 'class-validator';
import { CompanyStatus } from '../../../generated/prisma/enums.js';

export class UpdateCompanyStatusDto {
  @IsEnum(CompanyStatus, { message: 'El estado debe ser ACTIVE o SUSPENDED' })
  status!: CompanyStatus;
}
