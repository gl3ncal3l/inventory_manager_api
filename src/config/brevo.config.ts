import { registerAs } from '@nestjs/config';

export interface BrevoConfig {
    apiKey: string;
    senderEmail: string;
    senderName: string;
}

export const brevoConfig = registerAs(
    'brevo',
    (): BrevoConfig => ({
        apiKey: process.env.BREVO_API_KEY ?? '',
        senderEmail: process.env.BREVO_SENDER_EMAIL ?? 'noreply@inventory.local',
        senderName: process.env.BREVO_SENDER_NAME ?? 'Inventory Manager',
    }),
);
