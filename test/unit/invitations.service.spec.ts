import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../src/config/app.config.js';
import { InvitationsService } from '../../src/modules/invitations/invitations.service.js';
import type { HasherPort } from '../../src/shared/domain/ports/hasher.port.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { createMockEmailPort } from '../mocks/infrastructure.mock.js';

describe('InvitationsService', () => {
  const appCfg: AppConfig = {
    nodeEnv: 'test',
    port: 3000,
    corsOrigins: ['http://localhost:5173'],
    frontendUrl: 'http://localhost:5173',
    swaggerEnabled: true,
    swaggerPath: 'docs',
  };

  function setup() {
    const tx = {
      company: { findFirst: vi.fn() },
      user: { findUnique: vi.fn(), create: vi.fn() },
      branch: { findFirst: vi.fn() },
      companyInvitation: { updateMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
      companyInvitation: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    };
    const hasher: HasherPort = {
      hash: vi.fn().mockResolvedValue('hashed-pass'),
      compare: vi.fn(),
    };
    const emailPort = createMockEmailPort();

    const service = new InvitationsService(prisma as never, hasher, emailPort as never, appCfg);
    return { service, prisma, tx, emailPort, hasher };
  }

  const owner: AuthenticatedUser = {
    userId: 10,
    sessionId: 's1',
    email: 'owner@demo.gt',
    platformRole: null,
    companyId: 1,
    companyRole: 'OWNER',
    branchId: null,
  };

  it('requires branchId when inviting an EMPLOYEE', async () => {
    const { service, tx } = setup();
    tx.company.findFirst.mockResolvedValue({ id: 1, name: 'Demo', status: 'ACTIVE' });
    tx.user.findUnique.mockResolvedValue(null);

    await expect(
      service.create(owner, { email: 'emp@demo.gt', role: 'EMPLOYEE' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invitation when email already belongs to a user', async () => {
    const { service, tx } = setup();
    tx.company.findFirst.mockResolvedValue({ id: 1, name: 'Demo', status: 'ACTIVE' });
    tx.user.findUnique.mockResolvedValue({ id: 99 });

    await expect(
      service.create(owner, { email: 'existing@demo.gt', role: 'EMPLOYEE', branchId: 2 }),
    ).rejects.toThrow(ConflictException);
  });

  it('creates invitation, stores SHA-256 hash and sends email via Brevo', async () => {
    const { service, tx, emailPort } = setup();
    tx.company.findFirst.mockResolvedValue({ id: 1, name: 'Baterías Centro', status: 'ACTIVE' });
    tx.user.findUnique.mockResolvedValue(null);
    tx.branch.findFirst.mockResolvedValue({ id: 3 });
    tx.companyInvitation.create.mockResolvedValue({
      id: 50,
      email: 'vendedor@demo.gt',
      role: 'EMPLOYEE',
      branchId: 3,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    const result = await service.create(owner, {
      email: 'Vendedor@Demo.gt',
      role: 'EMPLOYEE',
      branchId: 3,
    });

    expect(result.email).toBe('vendedor@demo.gt');
    expect(emailPort.send).toHaveBeenCalledTimes(1);
    expect(tx.companyInvitation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        }),
      }),
    );
  });

  it('rejects expired invitation on accept', async () => {
    const { service, prisma } = setup();
    prisma.companyInvitation.findUnique.mockResolvedValue({
      id: 1,
      email: 'new@demo.gt',
      expiresAt: new Date(Date.now() - 1000),
      acceptedAt: null,
      revokedAt: null,
      company: { id: 1, name: 'Demo', status: 'ACTIVE', deletedAt: null },
    });

    await expect(
      service.accept({ token: 'abc', fullName: 'Juan', password: 'Password123' }),
    ).rejects.toThrow(BadRequestException);
  });
});
