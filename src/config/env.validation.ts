import { z } from 'zod';

const booleanFromEnv = z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const normalized = val.trim().toLowerCase();
        if (normalized === 'true' || normalized === '1') return true;
        if (normalized === 'false' || normalized === '0' || normalized === '') return false;
    }
    return val;
}, z.boolean());

export const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    CORS_ORIGINS: z.string().default('http://localhost:3873'),
    FRONTEND_URL: z.string().url().default('http://localhost:3873'),
    SWAGGER_ENABLED: booleanFromEnv.optional(),
    SWAGGER_PATH: z.string().min(1).default('docs'),

    // Base de datos MySQL
    DATABASE_URL: z.string().min(1, 'DATABASE_URL es requerida'),

    // Autenticación JWT y cookies
    JWT_SECRET: z.string().min(16, 'JWT_SECRET debe tener al menos 16 caracteres'),
    JWT_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET debe tener al menos 16 caracteres'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
    COOKIE_DOMAIN: z.string().optional(),
    COOKIE_SECURE: booleanFromEnv.default(false),

    // Cifrado simétrico AES-256
    CIPHER_KEY: z.string().min(32, 'CIPHER_KEY debe tener al menos 32 caracteres'),

    // Redis (sesiones y revocación)
    REDIS_HOST: z.string().min(1).default('localhost'),
    REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
    REDIS_PASSWORD: z.string().optional(),
    REDIS_DB: z.coerce.number().int().min(0).max(15).default(0),

    // Brevo (envío de invitaciones)
    BREVO_API_KEY: z.string().optional().default(''),
    BREVO_SENDER_EMAIL: z.string().email().default('noreply@inventory.local'),
    BREVO_SENDER_NAME: z.string().min(1).default('Inventory Manager'),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(rawEnv: Record<string, unknown>): EnvConfig {
    const result = envSchema.safeParse(rawEnv);

    if (!result.success) {
        const details = result.error.issues
            .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
            .join('\n');
        throw new Error(`Error en la validación de variables de entorno:\n${details}`);
    }

    return result.data;
}
