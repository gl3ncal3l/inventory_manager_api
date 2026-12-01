import { Inject, Injectable, Logger } from '@nestjs/common';
import { brevoConfig, type BrevoConfig } from '../../../config/brevo.config.js';
import { EmailPort, type SendEmailPayload } from '../../domain/ports/email.port.js';

@Injectable()
export class BrevoEmailService extends EmailPort {
    private readonly logger = new Logger(BrevoEmailService.name);
    private readonly endpoint = 'https://api.brevo.com/v3/smtp/email';

    constructor(@Inject(brevoConfig.KEY) private readonly config: BrevoConfig) {
        super();
    }

    async send(payload: SendEmailPayload): Promise<void> {
        if (!this.config.apiKey) {
            this.logger.warn(
                `BREVO_API_KEY no configurada; correo omitido para ${payload.to.map((r) => r.email).join(', ')}`,
            );
            return;
        }

        const response = await fetch(this.endpoint, {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                'api-key': this.config.apiKey,
            },
            body: JSON.stringify({
                sender: {
                    email: this.config.senderEmail,
                    name: this.config.senderName,
                },
                to: payload.to,
                subject: payload.subject,
                htmlContent: payload.htmlContent,
                textContent: payload.textContent,
            }),
        });

        if (!response.ok) {
            const body = await response.text();
            this.logger.error(`Error enviando correo vía Brevo (${response.status}): ${body}`);
            throw new Error(`No se pudo enviar el correo vía Brevo (status ${response.status})`);
        }
    }
}
