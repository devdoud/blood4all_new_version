import { HttpStatus, Injectable } from '@nestjs/common';
import { AccountStatus, AlertStatus, Appointment, AppointmentStatus } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { EligibilityService } from '../donors/eligibility.service';
import { CreateAppointmentDto, UpdateAppointmentDto } from './dto/appointment.dto';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibility: EligibilityService,
  ) {}

  async create(user: AuthUser, dto: CreateAppointmentDto): Promise<Appointment> {
    const donorId = user.donorProfileId!;
    if (dto.slotAt <= new Date()) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'Le rendez-vous doit être fixé dans le futur.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const bank = await this.prisma.bloodBank.findUnique({ where: { id: dto.bankId } });
    if (!bank || bank.status !== AccountStatus.ACTIVE) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Banque introuvable ou inactive.',
        HttpStatus.NOT_FOUND,
      );
    }

    await this.assertBookable(donorId, dto.slotAt);

    let tensionAlertId: string | undefined;
    if (dto.tensionAlertId) {
      const alert = await this.prisma.tensionAlert.findUnique({ where: { id: dto.tensionAlertId } });
      if (!alert || alert.bankId !== dto.bankId || alert.status !== AlertStatus.ACTIVE) {
        throw new AppException(
          ErrorCodes.NOT_FOUND,
          'Alerte de tension introuvable, inactive ou incohérente avec la banque choisie.',
          HttpStatus.NOT_FOUND,
        );
      }
      tensionAlertId = alert.id;
    }

    return this.prisma.appointment.create({
      data: {
        id: newId(),
        donorId,
        bankId: dto.bankId,
        slotAt: dto.slotAt,
        origin: dto.origin ?? (tensionAlertId ? 'alert' : 'spontaneous'),
        tensionAlertId,
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateAppointmentDto): Promise<Appointment> {
    const appointment = await this.loadOwned(user, id);
    if (appointment.status !== AppointmentStatus.SCHEDULED) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Ce rendez-vous ne peut plus être modifié.',
        HttpStatus.CONFLICT,
      );
    }

    if (dto.cancel) {
      return this.prisma.appointment.update({
        where: { id },
        data: { status: AppointmentStatus.CANCELLED },
      });
    }

    if (dto.slotAt) {
      if (dto.slotAt <= new Date()) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          'Le nouveau créneau doit être dans le futur.',
          HttpStatus.BAD_REQUEST,
        );
      }
      await this.assertBookable(appointment.donorId, dto.slotAt);
      return this.prisma.appointment.update({
        where: { id },
        data: { slotAt: dto.slotAt, remindedJ2: false, remindedJ0: false },
      });
    }

    return appointment;
  }

  listMine(user: AuthUser): Promise<Appointment[]> {
    return this.prisma.appointment.findMany({
      where: { donorId: user.donorProfileId! },
      orderBy: { slotAt: 'asc' },
    });
  }

  private async loadOwned(user: AuthUser, id: string): Promise<Appointment> {
    const appointment = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appointment) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Rendez-vous introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (appointment.donorId !== user.donorProfileId) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        "Vous ne pouvez gérer que vos propres rendez-vous.",
        HttpStatus.FORBIDDEN,
      );
    }
    return appointment;
  }

  /**
   * Verrouille les fréquences légales (ENF-ETH-03) : aucun rendez-vous avant la
   * date d'éligibilité effective, ni pour un profil définitivement ajourné.
   */
  private async assertBookable(donorId: string, slotAt: Date): Promise<void> {
    const eligibility = await this.eligibility.getEligibility(donorId);
    if (eligibility.state === 'PERM_DEFERRED') {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Ce profil ne peut plus prendre de rendez-vous de don.',
        HttpStatus.CONFLICT,
      );
    }
    if (eligibility.effectiveEligibleAt && slotAt < eligibility.effectiveEligibleAt) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        `Vous ne serez éligible qu'à partir du ${eligibility.effectiveEligibleAt.toISOString().slice(0, 10)}. Choisissez une date ultérieure.`,
        HttpStatus.CONFLICT,
        { eligibleFrom: eligibility.effectiveEligibleAt },
      );
    }
  }
}
