import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { authConfig, type AuthConfig } from '../../../../config/auth.config.js';
import { CipherPort } from '../../../domain/ports/cipher.port.js';

@Injectable()
export class AesCipherService extends CipherPort {
    private readonly algorithm = 'aes-256-gcm';
    private readonly key: Buffer;

    constructor(@Inject(authConfig.KEY) config: AuthConfig) {
        super();
        this.key = createHash('sha256').update(config.cipherKey).digest();
    }

    encrypt(plainText: string): string {
        const iv = randomBytes(12);
        const cipher = createCipheriv(this.algorithm, this.key, iv);
        const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
        const authTag = cipher.getAuthTag();
        return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
    }

    decrypt(cipherText: string): string {
        const [ivHex, tagHex, dataHex] = cipherText.split(':');
        if (!ivHex || !tagHex || !dataHex) {
            throw new Error('Formato de texto cifrado inválido');
        }

        const decipher = createDecipheriv(this.algorithm, this.key, Buffer.from(ivHex, 'hex'));
        decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
        const decrypted = Buffer.concat([
            decipher.update(Buffer.from(dataHex, 'hex')),
            decipher.final(),
        ]);
        return decrypted.toString('utf8');
    }

    encryptAndReplace<T extends Record<string, unknown>>(obj: T, fields: (keyof T)[]): T {
        const copy = { ...obj };
        for (const field of fields) {
            const value = copy[field];
            if (typeof value === 'string' && value.length > 0) {
                copy[field] = this.encrypt(value) as T[keyof T];
            }
        }
        return copy;
    }
}
