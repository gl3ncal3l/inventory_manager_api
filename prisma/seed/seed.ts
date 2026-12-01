import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { paymentMethods, units } from './data/catalogs.js';
import { guatemalaDepartments } from './data/guatemala-locations.js';

/**
 * Seed idempotente: puede ejecutarse varias veces sin duplicar datos.
 * Uso: `pnpm db:seed` (también se ejecuta tras `pnpm db:reset`).
 */

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variable de entorno requerida: ${name}`);
  return value;
}

function createAdapter(databaseUrl: string): PrismaMariaDb {
  const url = new URL(databaseUrl);
  return new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    connectionLimit: 5,
    // MySQL 8 usa caching_sha2_password; necesario sin TLS en desarrollo.
    allowPublicKeyRetrieval: true,
  });
}

const prisma = new PrismaClient({ adapter: createAdapter(requireEnv('DATABASE_URL')) });

async function seedGuatemalaLocations() {
  await prisma.department.createMany({
    data: guatemalaDepartments.map(({ code, name }) => ({ code, name })),
    skipDuplicates: true,
  });

  const savedDepartments = await prisma.department.findMany({
    select: { id: true, code: true },
  });
  const deptIdByCode = new Map(savedDepartments.map((d) => [d.code, d.id]));

  const municipalitiesData = guatemalaDepartments.flatMap((dept) => {
    const departmentId = deptIdByCode.get(dept.code);
    if (!departmentId) {
      throw new Error(`No se encontró el departamento con código ${dept.code}`);
    }
    return dept.municipalities.map((m) => ({
      departmentId,
      code: m.code,
      name: m.name,
    }));
  });

  await prisma.municipality.createMany({
    data: municipalitiesData,
    skipDuplicates: true,
  });
}

async function seedGlobalCatalogs() {
  for (const unit of units) {
    await prisma.unit.upsert({
      where: { code: unit.code },
      update: { name: unit.name, allowsDecimals: unit.allowsDecimals },
      create: unit,
    });
  }

  for (const method of paymentMethods) {
    await prisma.paymentMethod.upsert({
      where: { code: method.code },
      update: { name: method.name },
      create: method,
    });
  }
}

async function seedSuperAdmin() {
  const email = requireEnv('SEED_SUPER_ADMIN_EMAIL').toLowerCase();
  const password = requireEnv('SEED_SUPER_ADMIN_PASSWORD');
  const fullName = process.env.SEED_SUPER_ADMIN_NAME ?? 'Super Administrador';

  // No se sobrescribe la contraseña ni el rol si el usuario ya existe.
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      fullName,
      passwordHash: await bcrypt.hash(password, 12),
      platformRole: 'SUPER_ADMIN',
      status: 'ACTIVE',
    },
  });
}

async function main() {
  console.log('🌱 Ejecutando seed...');
  await seedGuatemalaLocations();
  await seedGlobalCatalogs();
  await seedSuperAdmin();
  console.log('✅ Seed completado (22 departamentos, 340 municipios, catálogos globales y SUPER_ADMIN).');
}

main()
  .catch((error: unknown) => {
    console.error('❌ Error en el seed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
