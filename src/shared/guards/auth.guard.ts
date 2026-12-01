import {
    CanActivate,
    ExecutionContext,
    Inject,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { authConfig, type AuthConfig } from '../../config/auth.config.js';
import { IS_PUBLIC_KEY } from '../decorators/roles.decorator.js';
import type { AuthenticatedUser, JwtPayload } from '../domain/types/authenticated-user.type.js';
import { RedisService } from '../infrastructure/redis/redis.service.js';

export const ACCESS_TOKEN_COOKIE = 'access_token';

type RequestWithUser = Request & { user?: AuthenticatedUser };

@Injectable()
export class AuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly jwtService: JwtService,
        private readonly redisService: RedisService,
        @Inject(authConfig.KEY) private readonly config: AuthConfig,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic) return true;

        const request = context.switchToHttp().getRequest<RequestWithUser>();
        const token = this.extractToken(request);
        if (!token) {
            throw new UnauthorizedException('Token de autenticación requerido');
        }

        let payload: JwtPayload;
        try {
            payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
                secret: this.config.jwtSecret,
            });
        } catch {
            throw new UnauthorizedException('Token inválido o expirado');
        }

        const session = await this.redisService.getSession(payload.sid);
        if (!session || session.userId !== payload.sub) {
            throw new UnauthorizedException('Sesión expirada o revocada');
        }

        request.user = session;
        return true;
    }

    private extractToken(request: Request): string | undefined {
        const cookies = request.cookies as Record<string, string | undefined> | undefined;
        if (cookies?.[ACCESS_TOKEN_COOKIE]) {
            return cookies[ACCESS_TOKEN_COOKIE];
        }

        const authHeader = request.headers.authorization;
        if (!authHeader) return undefined;
        const [scheme, token] = authHeader.split(' ');
        return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
    }
}
