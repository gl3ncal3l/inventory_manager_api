import { BadRequestException, HttpStatus, type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../src/generated/prisma/client.js';
import { AllExceptionsFilter } from '../../src/shared/infrastructure/filters/all-exceptions.filter.js';

function createHost(url = '/test') {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ method: 'POST', url }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it('formats HttpException consistently', () => {
    const { host, status, json } = createHost('/sales');
    filter.catch(new BadRequestException('Stock insuficiente'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        message: 'Stock insuficiente',
        path: '/sales',
      }),
    );
  });

  it('maps Prisma P2002 unique violation to 409 Conflict', () => {
    const { host, status, json } = createHost('/products');
    const prismaError = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '7.10.1',
    });

    filter.catch(prismaError, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 409,
        error: 'Conflict',
      }),
    );
  });

  it('maps Prisma P2025 not found to 404 Not Found', () => {
    const { host, status } = createHost('/products/99');
    const prismaError = new Prisma.PrismaClientKnownRequestError('Record not found', {
      code: 'P2025',
      clientVersion: '7.10.1',
    });

    filter.catch(prismaError, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
  });

  it('maps MySQL CHECK constraint violation (3819) to 400 Bad Request', () => {
    const { host, status } = createHost('/stock');
    filter.catch(new Error("Check constraint 'chk_stock_quantity_non_negative' is violated (3819)"), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
  });

  it('hides internal details on unexpected errors', () => {
    const { host, status, json } = createHost('/boom');
    filter.catch(new Error('DB connection dropped'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        message: 'Ocurrió un error interno inesperado',
      }),
    );
  });
});
