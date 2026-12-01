import { registerAs } from '@nestjs/config';

export interface AuthConfig {
    jwtSecret: string;
    jwtExpiresIn: string;
    jwtRefreshSecret: string;
    jwtRefreshExpiresIn: string;
    cookieDomain?: string;
    cookieSecure: boolean;
    cipherKey: string;
}

export const authConfig = registerAs(
    'auth',
    (): AuthConfig => ({
        jwtSecret: process.env.JWT_SECRET ?? '',
        jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
        jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
        jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
        cookieDomain: process.env.COOKIE_DOMAIN || undefined,
        cookieSecure: process.env.COOKIE_SECURE === 'true' || process.env.COOKIE_SECURE === '1',
        cipherKey: process.env.CIPHER_KEY ?? '',
    }),
);
