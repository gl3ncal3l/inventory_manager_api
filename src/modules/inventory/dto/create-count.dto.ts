import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateCountDto {
  @IsInt()
  @Min(1)
  branchId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;
}
