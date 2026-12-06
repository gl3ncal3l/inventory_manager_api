import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { CompanyRole, UserStatus } from '../../../generated/prisma/enums.js';

export class ListUsersQueryDto {
  @IsOptional()
  @IsEnum(CompanyRole)
  companyRole?: CompanyRole;

  @IsOptional()
  @IsInt()
  @Min(1)
  branchId?: number;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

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
