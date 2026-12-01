import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { authConfig, type AuthConfig } from '../config/auth.config.js';
import { CipherPort } from './domain/ports/cipher.port.js';
import { EmailPort } from './domain/ports/email.port.js';
import { HasherPort } from './domain/ports/hasher.port.js';
import { RolesGuard } from './guards/roles.guard.js';
import { AuthGuard } from './guards/auth.guard.js';
import { BrevoEmailService } from './infrastructure/email/brevo-email.service.js';
import { AllExceptionsFilter } from './infrastructure/filters/all-exceptions.filter.js';
import { PrismaService } from './infrastructure/prisma/prisma.service.js';
import { RedisService } from './infrastructure/redis/redis.service.js';
import { AesCipherService } from './infrastructure/security/cipher/aes-cipher.service.js';
import { BcryptHasherService } from './infrastructure/security/hashing/bcrypt-hasher.service.js';

@Global()
@Module({
    imports: [
        JwtModule.registerAsync({
            inject: [authConfig.KEY],
            useFactory: (config: AuthConfig) => ({
                secret: config.jwtSecret,
                signOptions: {
                    expiresIn: config.jwtExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
                },
            }),
        }),
    ],
    providers: [
        PrismaService,
        RedisService,
        AuthGuard,
        RolesGuard,
        AllExceptionsFilter,
        { provide: HasherPort, useClass: BcryptHasherService },
        { provide: CipherPort, useClass: AesCipherService },
        { provide: EmailPort, useClass: BrevoEmailService },
    ],
    exports: [
        JwtModule,
        PrismaService,
        RedisService,
        AuthGuard,
        RolesGuard,
        AllExceptionsFilter,
        HasherPort,
        CipherPort,
        EmailPort,
    ],
})
export class SharedModule { }
