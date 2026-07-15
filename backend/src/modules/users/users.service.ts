import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { AuthUser } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import { SafeUser, toSafeUser } from './safe-user.mapper';
import { USER_FULL_INCLUDE } from './user.types';
import { UpdateMeDto } from './dto/update-me.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: USER_FULL_INCLUDE,
    });
    return toSafeUser(user);
  }

  async updateMe(authUser: AuthUser, dto: UpdateMeDto): Promise<SafeUser> {
    if (dto.phone) {
      const conflict = await this.prisma.user.findFirst({
        where: { phone: dto.phone, id: { not: authUser.id } },
        select: { id: true },
      });
      if (conflict) {
        throw new AppException(
          ErrorCodes.CONFLICT,
          'Ce numéro de téléphone est déjà utilisé.',
          HttpStatus.CONFLICT,
        );
      }
      await this.prisma.user.update({ where: { id: authUser.id }, data: { phone: dto.phone } });
    }

    if (dto.hospital && authUser.doctor) {
      await this.prisma.doctorProfile.update({
        where: { id: authUser.doctor.profileId },
        data: { hospital: dto.hospital },
      });
    }

    if (authUser.donorProfileId) {
      const donorData: Record<string, unknown> = {};
      if (dto.commune !== undefined) donorData['commune'] = dto.commune;
      if (dto.consentAlerts !== undefined) donorData['consentAlerts'] = dto.consentAlerts;
      if (dto.consentCommunity !== undefined) donorData['consentCommunity'] = dto.consentCommunity;
      if (Object.keys(donorData).length > 0) {
        await this.prisma.donorProfile.update({
          where: { id: authUser.donorProfileId },
          data: donorData,
        });
      }
    }

    return this.getMe(authUser.id);
  }
}
