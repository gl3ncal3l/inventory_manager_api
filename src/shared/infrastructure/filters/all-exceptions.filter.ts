import {
    ArgumentsHost,
    Catch,
    ExceptionFilter,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../../generated/prisma/client.js';

interface ErrorResponseBody {
    statusCode: number;
    error: string;
    message: string | string[];
    timestamp: string;
    path: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
    private readonly logger = new Logger(AllExceptionsFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        const { statusCode, error, message } = this.resolveException(exception);

        if (statusCode >= 500) {
            this.logger.error(
                `${request.method} ${request.url} -> ${statusCode}`,
                exception instanceof Error ? exception.stack : String(exception),
            );
        }

        const body: ErrorResponseBody = {
            statusCode,
            error,
            message,
            timestamp: new Date().toISOString(),
            path: request.url,
        };

        response.status(statusCode).json(body);
    }

    private resolveException(exception: unknown): {
        statusCode: number;
        error: string;
        message: string | string[];
    } {
        if (exception instanceof HttpException) {
            const statusCode = exception.getStatus();
            const res = exception.getResponse();

            if (typeof res === 'string') {
                return { statusCode, error: exception.name, message: res };
            }

            const obj = res as { message?: string | string[]; error?: string };
            return {
                statusCode,
                error: obj.error ?? exception.name,
                message: obj.message ?? exception.message,
            };
        }

        if (exception instanceof Prisma.PrismaClientKnownRequestError) {
            return this.resolvePrismaError(exception);
        }

        if (this.isCheckConstraintError(exception)) {
            return {
                statusCode: HttpStatus.BAD_REQUEST,
                error: 'Bad Request',
                message: 'Los datos violan una regla de integridad en la base de datos',
            };
        }

        return {
            statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
            error: 'Internal Server Error',
            message: 'Ocurrió un error interno inesperado',
        };
    }

    private resolvePrismaError(exception: Prisma.PrismaClientKnownRequestError): {
        statusCode: number;
        error: string;
        message: string;
    } {
        switch (exception.code) {
            case 'P2002':
                return {
                    statusCode: HttpStatus.CONFLICT,
                    error: 'Conflict',
                    message: 'Ya existe un registro con los mismos datos únicos',
                };
            case 'P2003':
                return {
                    statusCode: HttpStatus.BAD_REQUEST,
                    error: 'Bad Request',
                    message: 'Referencia inválida o registro en uso por otras operaciones',
                };
            case 'P2025':
                return {
                    statusCode: HttpStatus.NOT_FOUND,
                    error: 'Not Found',
                    message: 'El registro solicitado no existe',
                };
            default:
                return {
                    statusCode: HttpStatus.BAD_REQUEST,
                    error: 'Database Error',
                    message: 'No se pudo completar la operación en la base de datos',
                };
        }
    }

    private isCheckConstraintError(exception: unknown): boolean {
        if (!(exception instanceof Error)) return false;
        return exception.message.includes('3819') || exception.message.includes('Check constraint');
    }
}
