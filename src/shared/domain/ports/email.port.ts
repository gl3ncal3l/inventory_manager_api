export interface SendEmailPayload {
    to: { email: string; name?: string }[];
    subject: string;
    htmlContent: string;
    textContent?: string;
}

export abstract class EmailPort {
    abstract send(payload: SendEmailPayload): Promise<void>;
}
