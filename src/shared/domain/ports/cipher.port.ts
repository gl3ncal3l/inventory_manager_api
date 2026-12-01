export abstract class CipherPort {
    abstract encrypt(plainText: string): string;
    abstract decrypt(cipherText: string): string;
    abstract encryptAndReplace<T extends Record<string, unknown>>(obj: T, fields: (keyof T)[]): T;
}
