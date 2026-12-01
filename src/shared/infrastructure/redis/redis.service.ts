import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { redisConfig, type RedisConfig } from '../../../config/redis.config.js';
import type { AuthenticatedUser } from '../../domain/types/authenticated-user.type.js';

const SESSION_PREFIX = 'session:';
const USER_SESSIONS_PREFIX = 'user_sessions:';

@Injectable()
export class RedisService implements OnModuleDestroy {
    private readonly logger = new Logger(RedisService.name);
    private readonly client: Redis;

    constructor(@Inject(redisConfig.KEY) config: RedisConfig) {
        this.client = new Redis({
            host: config.host,
            port: config.port,
            password: config.password,
            db: config.db,
            lazyConnect: true,
            maxRetriesPerRequest: 3,
        });

        this.client.on('error', (error: Error) => {
            this.logger.error(`Error en Redis: ${error.message}`);
        });
    }

    async get(key: string): Promise<string | null> {
        return this.client.get(key);
    }

    async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
        if (ttlSeconds && ttlSeconds > 0) {
            await this.client.set(key, value, 'EX', ttlSeconds);
            return;
        }
        await this.client.set(key, value);
    }

    async del(key: string): Promise<void> {
        await this.client.del(key);
    }

    async setSession(session: AuthenticatedUser, ttlSeconds: number): Promise<void> {
        const sessionKey = `${SESSION_PREFIX}${session.sessionId}`;
        const userSessionsKey = `${USER_SESSIONS_PREFIX}${session.userId}`;

        await this.client
            .multi()
            .set(sessionKey, JSON.stringify(session), 'EX', ttlSeconds)
            .sadd(userSessionsKey, session.sessionId)
            .expire(userSessionsKey, ttlSeconds)
            .exec();
    }

    async getSession(sessionId: string): Promise<AuthenticatedUser | null> {
        const raw = await this.client.get(`${SESSION_PREFIX}${sessionId}`);
        if (!raw) return null;
        return JSON.parse(raw) as AuthenticatedUser;
    }

    async deleteSession(sessionId: string, userId?: number): Promise<void> {
        const multi = this.client.multi().del(`${SESSION_PREFIX}${sessionId}`);
        if (userId !== undefined) {
            multi.srem(`${USER_SESSIONS_PREFIX}${userId}`, sessionId);
        }
        await multi.exec();
    }

    async deleteUserSessions(userId: number): Promise<void> {
        const userSessionsKey = `${USER_SESSIONS_PREFIX}${userId}`;
        const sessionIds = await this.client.smembers(userSessionsKey);
        if (sessionIds.length === 0) return;

        const keysToDelete = sessionIds.map((id) => `${SESSION_PREFIX}${id}`);
        await this.client.del(...keysToDelete, userSessionsKey);
    }

    async onModuleDestroy(): Promise<void> {
        if (this.client.status !== 'end' && this.client.status !== 'wait') {
            await this.client.quit();
        }
    }
}
