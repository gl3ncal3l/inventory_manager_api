import { vi, type Mock } from 'vitest';

export interface MockRedisService {
  get: Mock;
  set: Mock;
  del: Mock;
  setSession: Mock;
  getSession: Mock;
  deleteSession: Mock;
  deleteUserSessions: Mock;
}

export interface MockEmailPort {
  send: Mock;
}

export interface MockPrismaService {
  $transaction: Mock;
  $connect: Mock;
  $disconnect: Mock;
  user: { findUnique: Mock; findFirst: Mock; create: Mock; update: Mock };
  company: { findUnique: Mock; findMany: Mock; create: Mock; update: Mock };
  branch: { findUnique: Mock; findMany: Mock; create: Mock; update: Mock };
}

export function createMockRedisService(): MockRedisService {
  return {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    setSession: vi.fn(),
    getSession: vi.fn(),
    deleteSession: vi.fn(),
    deleteUserSessions: vi.fn(),
  };
}

export function createMockEmailPort(): MockEmailPort {
  return {
    send: vi.fn().mockResolvedValue(undefined),
  };
}

export function createMockPrismaService(): MockPrismaService {
  return {
    $transaction: vi.fn(),
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    user: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    company: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    branch: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  };
}
