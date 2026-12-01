import { registerAs } from '@nestjs/config';

export interface AppConfig {
    nodeEnv: 'development' | 'test' | 'production';
    port: number;
    corsOrigins: string[];
    frontendUrl: string;
}

export const appConfig = registerAs(
    'app',
    (): AppConfig => ({
        nodeEnv: (process.env.NODE_ENV as AppConfig['nodeEnv']) ?? 'development',
        port: Number(process.env.PORT ?? 3000),
        corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
        frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    }),
);
