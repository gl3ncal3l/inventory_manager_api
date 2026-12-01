import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { HasherPort } from '../../../domain/ports/hasher.port.js';

@Injectable()
export class BcryptHasherService extends HasherPort {
    private readonly saltRounds = 12;

    async hash(plain: string): Promise<string> {
        return bcrypt.hash(plain, this.saltRounds);
    }

    async compare(plain: string, hashed: string): Promise<boolean> {
        return bcrypt.compare(plain, hashed);
    }
}
