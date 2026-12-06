import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class AcceptInvitationDto {
  @IsString()
  @IsNotEmpty({ message: 'El token de invitación es requerido' })
  token!: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es requerido' })
  @MaxLength(150)
  fullName!: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(100)
  password!: string;
}
