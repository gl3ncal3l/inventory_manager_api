import { SetMetadata } from '@nestjs/common';
import type { CompanyRole, PlatformRole } from '../../generated/prisma/enums.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const PLATFORM_ROLES_KEY = 'platformRoles';
export const COMPANY_ROLES_KEY = 'companyRoles';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const PlatformRoles = (...roles: PlatformRole[]) => SetMetadata(PLATFORM_ROLES_KEY, roles);
export const CompanyRoles = (...roles: CompanyRole[]) => SetMetadata(COMPANY_ROLES_KEY, roles);
