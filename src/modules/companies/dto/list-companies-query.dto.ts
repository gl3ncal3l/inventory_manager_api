import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { CompanyStatus, PlatformAuditAction } from '../../../generated/prisma/enums.js';

export class ListCompaniesQueryDto {
  @IsOptional()
  @IsEnum(CompanyStatus)
  status?: CompanyStatus;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class ListAuditLogsQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  companyId?: number;

  @IsOptional()
  @IsEnum(PlatformAuditAction)
  action?: PlatformAuditAction;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
