import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { InventoryTransferStatus } from '../../../generated/prisma/enums.js';

export class ListTransfersQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  fromBranchId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  toBranchId?: number;

  @IsOptional()
  @IsEnum(InventoryTransferStatus)
  status?: InventoryTransferStatus;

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
