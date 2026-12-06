import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CompaniesService } from '../../src/modules/companies/companies.service.js';
import type { InvitationsService } from '../../src/modules/invitations/invitations.service.js';
import type { AuthenticatedUser } from '../../src/shared/domain/types/authenticated-user.type.js';
import { createMockRedisService } from '../mocks/infrastructure.mock.js';

describe('CompaniesService', () => {
  const superAdmin: AuthenticatedUser = {
    userId: 1,
    sessionId: 'sa-1',
    email: 'super@platform.gt',
    platformRole: 'SUPER_ADMIN',
    companyId: null,
    companyRole: null,
    branchId: null,
  };

  function setup() {
    const tx = {
      company: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      municipality: { findUnique: vi.fn() },
      branch: { create: vi.fn() },
      companySequence: { createMany: vi.fn() },
      customer: { create: vi.fn() },
      category: { create: vi.fn() },
      platformAuditLog: { create: vi.fn(), createMany: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => unknown) => cb(tx)),
      company: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn() },
      user: { findMany: vi.fn() },
      municipality: { findUnique: vi.fn() },
    };
    const redis = createMockRedisService();
    const invitationsService = {
      createInvitationInTransaction: vi.fn().mockResolvedValue({
        id: 11,
        email: 'owner@baterias.gt',
        role: 'OWNER',
        branchId: null,
        expiresAt: new Date(),
        rawToken: 'raw-token',
        companyName: 'Baterías GT',
      }),
      sendInvitationEmail: vi.fn().mockResolvedValue(undefined),
    } as unknown as InvitationsService;

    const service = new CompaniesService(prisma as never, redis as never, invitationsService);
    return { service, prisma, tx, redis, invitationsService };
  }

  it('creates company with initial branch, sequences, CF customer, General category and OWNER invite', async () => {
    const { service, tx, invitationsService } = setup();
    tx.company.findUnique.mockResolvedValue(null);
    tx.company.create.mockResolvedValue({ id: 7, name: 'Baterías GT', slug: 'baterias-gt' });
    tx.branch.create.mockResolvedValue({ id: 20, code: 'S01', name: 'Sucursal Zona 1' });

    const result = await service.createCompany(superAdmin, {
      name: 'Baterías GT',
      ownerEmail: 'owner@baterias.gt',
      initialBranchName: 'Sucursal Zona 1',
    });

    expect(result.company.slug).toBe('baterias-gt');
    expect(tx.companySequence.createMany).toHaveBeenCalledTimes(1);
    expect(tx.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ nit: 'CF' }) }),
    );
    expect(invitationsService.sendInvitationEmail).toHaveBeenCalledTimes(1);
  });

  it('throws ConflictException when slug already exists', async () => {
    const { service, tx } = setup();
    tx.company.findUnique.mockResolvedValue({ id: 99 });

    await expect(
      service.createCompany(superAdmin, {
        name: 'Baterías GT',
        ownerEmail: 'owner@baterias.gt',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('revokes all user Redis sessions when suspending a company', async () => {
    const { service, prisma, tx, redis } = setup();
    prisma.company.findFirst.mockResolvedValue({ id: 7, status: 'ACTIVE', deletedAt: null });
    tx.company.update.mockResolvedValue({ id: 7, status: 'SUSPENDED' });
    prisma.user.findMany.mockResolvedValue([{ id: 10 }, { id: 11 }]);

    await service.updateStatus(superAdmin, 7, { status: 'SUSPENDED' });

    expect(redis.deleteUserSessions).toHaveBeenCalledWith(10);
    expect(redis.deleteUserSessions).toHaveBeenCalledWith(11);
  });
});
