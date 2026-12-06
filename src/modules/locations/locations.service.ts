import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listDepartments() {
    return this.prisma.department.findMany({
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }

  async listMunicipalitiesByDepartment(departmentId: number) {
    const department = await this.prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true },
    });
    if (!department) {
      throw new NotFoundException(`Departamento ${departmentId} no encontrado`);
    }

    return this.prisma.municipality.findMany({
      where: { departmentId },
      orderBy: { name: 'asc' },
      select: { id: true, departmentId: true, code: true, name: true },
    });
  }
}
