import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import {
  CompanyRoles,
  PlatformRoles,
  Public,
} from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { CreateInvitationDto } from './dto/create-invitation.dto.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('Invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Enviar invitación por correo (SUPER_ADMIN o OWNER)' })
  @PlatformRoles('SUPER_ADMIN')
  @CompanyRoles('OWNER')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateInvitationDto) {
    return this.invitationsService.create(user, dto);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar invitaciones de la compañía' })
  @PlatformRoles('SUPER_ADMIN')
  @CompanyRoles('OWNER')
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('companyId', new ParseIntPipe({ optional: true })) companyId?: number,
  ) {
    return this.invitationsService.list(user, companyId);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reenviar invitación pendiente' })
  @PlatformRoles('SUPER_ADMIN')
  @CompanyRoles('OWNER')
  @Post(':id/resend')
  resend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.invitationsService.resend(user, id);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revocar invitación pendiente' })
  @PlatformRoles('SUPER_ADMIN')
  @CompanyRoles('OWNER')
  @Delete(':id')
  revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.invitationsService.revoke(user, id);
  }

  @Public()
  @ApiOperation({ summary: 'Aceptar invitación y crear cuenta de usuario' })
  @Post('accept')
  accept(@Body() dto: AcceptInvitationDto) {
    return this.invitationsService.accept(dto);
  }
}
