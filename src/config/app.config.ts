import { registerAs } from '@nestjs/config';

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  frontendUrl: string;
  swaggerEnabled: boolean;
  swaggerPath: string;
}

export const appConfig = registerAs('app', (): AppConfig => {
  const nodeEnv = (process.env.NODE_ENV as AppConfig['nodeEnv']) ?? 'development';
  const rawSwagger = process.env.SWAGGER_ENABLED?.trim().toLowerCase();
  const swaggerEnabled =
    rawSwagger === 'true' || rawSwagger === '1'
      ? true
      : rawSwagger === 'false' || rawSwagger === '0'
        ? false
        : nodeEnv !== 'production';

  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 3000),
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3873')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    frontendUrl: (process.env.FRONTEND_URL ?? 'http://localhost:3873').replace(/\/+$/, ''),
    swaggerEnabled,
    swaggerPath: (process.env.SWAGGER_PATH ?? 'docs').replace(/^\/+/, ''),
  };
});
