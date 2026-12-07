import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { authConfig, type AuthConfig } from '../../config/auth.config.js';
import { CurrentUser } from '../../shared/decorators/current-user.decorator.js';
import { PlatformRoles, Public } from '../../shared/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { ACCESS_TOKEN_COOKIE } from '../../shared/guards/auth.guard.js';
import { AuthService, type AuthTokensResponse } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';

export const REFRESH_TOKEN_COOKIE = 'refresh_token';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(authConfig.KEY) private readonly config: AuthConfig,
  ) {}

  @Public()
  @ApiOperation({ summary: 'Iniciar sesión (emite cookies HTTP-only y tokens JSON)' })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(dto);
    this.setAuthCookies(res, result);
    return result;
  }

  @Public()
  @ApiOperation({ summary: 'Renovar tokens usando el refresh token' })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Body() dto: RefreshTokenDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const token = dto.refreshToken ?? cookies?.[REFRESH_TOKEN_COOKIE];
    const result = await this.authService.refresh(token);
    this.setAuthCookies(res, result);
    return result;
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cerrar sesión actual y revocar en Redis' })
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user);
    this.clearAuthCookies(res);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Obtener sesión y contexto actual del usuario' })
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.me(user);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cambiar contraseña del usuario autenticado' })
  @Patch('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.changePassword(user, dto);
    this.clearAuthCookies(res);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Salir del modo soporte (SUPER_ADMIN)' })
  @PlatformRoles('SUPER_ADMIN')
  @Post('support/exit')
  @HttpCode(HttpStatus.OK)
  async exitSupportMode(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.exitSupportMode(user);
    this.setAuthCookies(res, result);
    return result;
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Entrar en modo soporte sobre una compañía (SUPER_ADMIN)' })
  @PlatformRoles('SUPER_ADMIN')
  @Post('support/:companyId')
  @HttpCode(HttpStatus.OK)
  async enterSupportMode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('companyId', ParseIntPipe) companyId: number,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.enterSupportMode(user, companyId, req.ip);
    this.setAuthCookies(res, result);
    return result;
  }

  private setAuthCookies(res: Response, tokens: AuthTokensResponse): void {
    const baseOptions = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.cookieSecure,
      domain: this.config.cookieDomain,
    };

    res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
      ...baseOptions,
      maxAge: this.authService.getAccessTtlSeconds() * 1000,
    });
    res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
      ...baseOptions,
      maxAge: this.authService.getRefreshTtlSeconds() * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    const baseOptions = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.cookieSecure,
      domain: this.config.cookieDomain,
    };
    res.clearCookie(ACCESS_TOKEN_COOKIE, baseOptions);
    res.clearCookie(REFRESH_TOKEN_COOKIE, baseOptions);
  }
}
