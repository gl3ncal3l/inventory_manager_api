import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class CloseCountDto {
  @IsOptional()
  @IsBoolean()
  applyAdjustments?: boolean = false;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;
}
