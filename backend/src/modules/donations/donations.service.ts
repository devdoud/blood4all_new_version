import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  AcquisitionChannel,
  Appointment,
  AppointmentStatus,
  Donation,
  DonationKind,
  DonationOutcome,
  DonorProfile,
} from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { BadgesService } from '../donors/badges.service';
import { EligibilityService } from '../donors/eligibility.service';
import { SmsChannel } from '../notifications/channels';
import { CreateDonationDto, CreateLightDonorDto } from './dto/donation.dto';

const CONVERSION_ELIGIBLE_CHANNELS: AcquisitionChannel[] = [
  AcquisitionChannel.ORGANIC,
  AcquisitionChannel.SMS_IMPORT,
];

@Injectable()
export class DonationsService {
  private readonly logger = new Logger(DonationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibility: EligibilityService,
    private readonly badges: BadgesService,
    private readonly sms: SmsChannel,
  ) {}

  /** Profil donneur léger (M15) — sans smartphone ni compte applicatif. */
  async createLightDonor(dto: CreateLightDonorDto): Promise<DonorProfile> {
    const existing = await this.prisma.donorProfile.findFirst({
      where: { OR: [{ phone: dto.phone }, { user: { phone: dto.phone } }] },
    });
    if (existing) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Un profil donneur existe déjà avec ce numéro de téléphone.',
        HttpStatus.CONFLICT,
        { donorProfileId: existing.id },
      );
    }

    return this.prisma.donorProfile.create({
      data: {
        id: newId(),
        phone: dto.phone,
        firstName: dto.firstName,
        lastName: dto.lastName,
        commune: dto.commune,
        declaredGroup: dto.declaredGroup,
        sex: dto.sex,
        smsOnly: true,
        acquisition: AcquisitionChannel.SMS_IMPORT,
      },
    });
  }

  /** Enregistrement d'un don (EF-M7-06) — pierre angulaire du Volet 2. */
  async create(bankId: string, dto: CreateDonationDto): Promise<{ donation: Donation }> {
    this.validate(dto);
    const donor = await this.resolveDonor(dto);
    const appointment = dto.appointmentId ? await this.loadAppointment(dto.appointmentId, donor.id) : null;

    const donatedAt = dto.donatedAt ?? new Date();
    const kind = dto.kind ?? DonationKind.WHOLE_BLOOD;

    const donation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.donation.create({
        data: {
          id: newId(),
          donorId: donor.id,
          bankId,
          type: dto.type,
          outcome: dto.outcome,
          kind,
          donatedAt,
          returnDate: dto.outcome === DonationOutcome.DEFERRED_TEMP ? dto.returnDate : null,
          appointmentId: appointment?.id,
        },
      });

      const donorUpdate: Record<string, unknown> = {};
      if (dto.confirmedGroup) {
        donorUpdate['confirmedGroup'] = dto.confirmedGroup;
      }
      if (dto.outcome === DonationOutcome.COLLECTED) {
        donorUpdate['deferredUntil'] = null;
      } else if (dto.outcome === DonationOutcome.DEFERRED_TEMP) {
        donorUpdate['deferredUntil'] = dto.returnDate;
      } else if (dto.outcome === DonationOutcome.DEFERRED_PERM) {
        donorUpdate['deferredUntil'] = null;
        donorUpdate['state'] = 'PERM_DEFERRED'; // transition explicite vers l'état terminal
      }
      // EF-M14-04 : la donation de compensation attribue le canal d'acquisition,
      // sauf si un canal déjà plus spécifique (parrainage, campagne...) est en place.
      if (dto.type === 'REPLACEMENT' && CONVERSION_ELIGIBLE_CHANNELS.includes(donor.acquisition)) {
        donorUpdate['acquisition'] = AcquisitionChannel.REPLACEMENT_CONVERT;
      }
      if (Object.keys(donorUpdate).length > 0) {
        await tx.donorProfile.update({ where: { id: donor.id }, data: donorUpdate });
      }

      if (appointment) {
        await tx.appointment.update({
          where: { id: appointment.id },
          data: { status: AppointmentStatus.HONORED },
        });
        // EF-M9-04 : progression de l'objectif collectif — seules les poches
        // effectivement collectées comptent (un ajournement ne réduit pas le déficit).
        if (appointment.tensionAlertId && dto.outcome === DonationOutcome.COLLECTED) {
          await tx.tensionAlert.update({
            where: { id: appointment.tensionAlertId },
            data: { collectedUnits: { increment: 1 } },
          });
        }
      }

      return created;
    });

    // Recalcule nextEligibleAt / state depuis l'historique réel — hors transaction :
    // relit ce qui vient d'être écrit ; le don reste acquis même si ce recalcul échoue.
    await this.eligibility.recompute(donor.id);

    // EF-M10-01/ENF-ETH-02 : les jalons comptent toute visite, quelle que soit l'issue.
    await this.badges.checkAndAward(donor.id);

    // EF-M14-01 : invitation SMS si don de compensation et donneur sans compte applicatif.
    if (dto.type === 'REPLACEMENT' && !donor.userId) {
      const phone = donor.phone ?? dto.phone;
      if (phone) {
        await this.sms.send(
          phone,
          `Merci pour votre don à Blood4All. Vous avez déjà sauvé une vie : créez votre compte pour donner régulièrement → https://blood4all.example/inscription?tel=${encodeURIComponent(phone)}`,
        );
        this.logger.log(`Invitation de conversion envoyée (EF-M14-01) à un donneur de compensation: ${donor.id}`);
      }
    }

    return { donation };
  }

  private validate(dto: CreateDonationDto): void {
    if (Boolean(dto.donorProfileId) === Boolean(dto.phone)) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'Fournissez soit donorProfileId (scan de la carte), soit phone (saisie manuelle) — pas les deux, pas aucun.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.outcome === DonationOutcome.DEFERRED_TEMP) {
      if (!dto.returnDate) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          'La date de retour est obligatoire pour un ajournement temporaire.',
          HttpStatus.BAD_REQUEST,
        );
      }
      if (dto.returnDate <= new Date()) {
        throw new AppException(
          ErrorCodes.VALIDATION_ERROR,
          'La date de retour doit être dans le futur.',
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    if (dto.outcome !== DonationOutcome.DEFERRED_TEMP && dto.returnDate) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        "La date de retour ne s'applique qu'à un ajournement temporaire.",
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.donatedAt && dto.donatedAt > new Date()) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'La date du don ne peut pas être dans le futur.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async resolveDonor(dto: CreateDonationDto): Promise<DonorProfile> {
    if (dto.donorProfileId) {
      const donor = await this.prisma.donorProfile.findUnique({
        where: { id: dto.donorProfileId },
      });
      if (!donor) {
        throw new AppException(
          ErrorCodes.NOT_FOUND,
          'Donneur introuvable.',
          HttpStatus.NOT_FOUND,
        );
      }
      return donor;
    }

    const donor = await this.prisma.donorProfile.findFirst({
      where: { OR: [{ phone: dto.phone }, { user: { phone: dto.phone } }] },
    });
    if (!donor) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        "Aucun donneur ne correspond à ce numéro. Créez d'abord un profil léger (POST /banks/{id}/donors/light).",
        HttpStatus.NOT_FOUND,
      );
    }
    return donor;
  }

  private async loadAppointment(appointmentId: string, donorId: string): Promise<Appointment> {
    const appointment = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appointment || appointment.donorId !== donorId) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'Rendez-vous introuvable pour ce donneur.',
        HttpStatus.NOT_FOUND,
      );
    }
    return appointment;
  }
}
