import type { CompanyRole, PlatformRole } from '../../../generated/prisma/enums.js';

export interface AuthenticatedUser {
    userId: number;
    sessionId: string;
    email: string;
    platformRole: PlatformRole | null;
    companyId: number | null;
    companyRole: CompanyRole | null;
    branchId: number | null;
    actingAs?: 'SUPPORT';
}

export interface JwtPayload {
    sub: number;
    sid: string;
    email: string;
    platformRole: PlatformRole | null;
    companyId: number | null;
    companyRole: CompanyRole | null;
    branchId: number | null;
    actingAs?: 'SUPPORT';
}
