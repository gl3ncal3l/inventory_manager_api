import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo no puede estar vacío' })
  @MaxLength(150)
  fullName!: string;
}
