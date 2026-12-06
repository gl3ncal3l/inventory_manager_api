import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../shared/domain/types/authenticated-user.type.js';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(actor: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        platformRole: true,
        companyRole: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        company: { select: { id: true, name: true, slug: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return user;
  }

  async updateProfile(actor: AuthenticatedUser, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: actor.userId },
      data: { fullName: dto.fullName.trim() },
      select: {
        id: true,
        email: true,
        fullName: true,
        updatedAt: true,
      },
    });
  }
}
