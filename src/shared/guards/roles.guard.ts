import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { CompanyRole, PlatformRole } from '../../generated/prisma/enums.js';
import {
    COMPANY_ROLES_KEY,
    IS_PUBLIC_KEY,
    PLATFORM_ROLES_KEY,
} from '../decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../domain/types/authenticated-user.type.js';

type RequestWithUser = Request & { user?: AuthenticatedUser };

@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) { }

    canActivate(context: ExecutionContext): boolean {
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic) return true;

        const requiredPlatformRoles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(
            PLATFORM_ROLES_KEY,
            [context.getHandler(), context.getClass()],
        );
        const requiredCompanyRoles = this.reflector.getAllAndOverride<CompanyRole[] | undefined>(
            COMPANY_ROLES_KEY,
            [context.getHandler(), context.getClass()],
        );

        if (!requiredPlatformRoles?.length && !requiredCompanyRoles?.length) {
            return true;
        }

        const { user } = context.switchToHttp().getRequest<RequestWithUser>();
        if (!user) {
            throw new ForbiddenException('No tienes permisos para realizar esta acción');
        }

        const matchesPlatform =
            requiredPlatformRoles?.length &&
            user.platformRole !== null &&
            requiredPlatformRoles.includes(user.platformRole);

        const matchesCompany =
            requiredCompanyRoles?.length &&
            user.companyRole !== null &&
            requiredCompanyRoles.includes(user.companyRole);

        if (!matchesPlatform && !matchesCompany) {
            throw new ForbiddenException('No tienes permisos para realizar esta acción');
        }

        return true;
    }
}
