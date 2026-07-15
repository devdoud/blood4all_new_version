import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { generateKeyPairSync } from 'crypto';
// jsonwebtoken en direct : le JwtModule global est configuré en HS256 (sessions)
// et son secret prendrait le pas sur la clé ES256 passée par appel.
import * as jwt from 'jsonwebtoken';
import { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { ConfigService } from '../../config/config.service';
import { PrismaService } from '../../prisma/prisma.service';
import { VerifyQrDto } from './dto/verify-qr.dto';

/**
 * QR de retrait (plan §5.5, EF-M4-06) : JWS ES256 dont le payload ne contient
 * QUE `jti` (anti-rejeu) et `rid` (réservation) — jamais de donnée patient.
 * Les détails ne sont révélés qu'après vérification serveur, à la banque concernée.
 */

export type QrVerdict =
  'VALID' | 'ALREADY_USED' | 'EXPIRED' | 'CANCELLED' | 'INVALID_SIGNATURE' | 'NOT_FOUND';

export interface QrVerification {
  verdict: QrVerdict;
  message: string;
  reservation?: {
    id: string;
    patientName: string;
    patientAge: number;
    patientSex: string;
    service: string | null;
    product: string;
    bloodGroup: string;
    quantity: number;
    urgency: string;
    expiresAt: Date | null;
    doctor: {
      firstName: string;
      lastName: string;
      hospital: string;
      nationalOrderNo: string;
      phone: string;
    };
  };
}

const VERDICT_MESSAGES: Record<QrVerdict, string> = {
  VALID: 'Réservation valide. Vérifiez l’identité du porteur avant de confirmer le retrait.',
  ALREADY_USED: 'Ce QR a déjà été utilisé : les poches ont déjà été retirées.',
  EXPIRED: 'Cette réservation a expiré : le stock a été libéré.',
  CANCELLED: 'Cette réservation a été annulée ou refusée.',
  INVALID_SIGNATURE: 'QR falsifié ou illisible : signature invalide.',
  NOT_FOUND: 'Aucune réservation ne correspond à ce code.',
};

interface QrPayload {
  jti: string;
  rid: string;
}

@Injectable()
export class QrService {
  private readonly logger = new Logger(QrService.name);
  private readonly privateKey: string;
  private readonly publicKey: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    if (config.env.QR_JWS_PRIVATE_KEY && config.env.QR_JWS_PUBLIC_KEY) {
      this.privateKey = config.env.QR_JWS_PRIVATE_KEY;
      this.publicKey = config.env.QR_JWS_PUBLIC_KEY;
    } else {
      // Hors production uniquement (l'env schema l'impose en prod) : paire éphémère.
      const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      this.privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
      this.publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
      this.logger.warn('Clés QR JWS éphémères générées (dev/test) — à configurer en production.');
    }
  }

  /** Signe le JWS d'un QrToken. Payload minimal : jti + rid, exp = expiration de la réservation. */
  sign(jti: string, reservationId: string, expiresAt: Date): string {
    const expiresInSec = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
    return jwt.sign({ rid: reservationId }, this.privateKey, {
      algorithm: 'ES256',
      jwtid: jti,
      expiresIn: expiresInSec,
    });
  }

  /** Extrait { jti, rid } d'un JWS si la signature est valide (l'expiration est jugée côté réservation). */
  decode(jws: string): QrPayload | null {
    try {
      return jwt.verify(jws, this.publicKey, {
        algorithms: ['ES256'],
        ignoreExpiration: true,
      }) as QrPayload;
    } catch {
      return null;
    }
  }

  /**
   * Vérification au scan (EF-M4-06) : toujours 200 avec un verdict explicite —
   * l'agent voit immédiatement VALIDE ou le motif exact du rejet.
   * Une banque ne peut vérifier que ses propres réservations (403 sinon).
   */
  async verify(user: AuthUser, dto: VerifyQrDto): Promise<QrVerification> {
    const token = await this.resolveToken(dto);
    if (token === 'INVALID_SIGNATURE') {
      return { verdict: 'INVALID_SIGNATURE', message: VERDICT_MESSAGES.INVALID_SIGNATURE };
    }
    if (!token) {
      return { verdict: 'NOT_FOUND', message: VERDICT_MESSAGES.NOT_FOUND };
    }

    const reservation = token.reservation;
    if (!user.bank || reservation.bankId !== user.bank.bankId) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Cette réservation concerne une autre banque.',
        HttpStatus.FORBIDDEN,
      );
    }

    if (token.usedAt || reservation.status === ReservationStatus.WITHDRAWN) {
      return { verdict: 'ALREADY_USED', message: VERDICT_MESSAGES.ALREADY_USED };
    }
    if (reservation.status === ReservationStatus.EXPIRED) {
      return { verdict: 'EXPIRED', message: VERDICT_MESSAGES.EXPIRED };
    }
    if (
      reservation.status === ReservationStatus.CANCELLED ||
      reservation.status === ReservationStatus.REFUSED ||
      reservation.status === ReservationStatus.PENDING
    ) {
      return { verdict: 'CANCELLED', message: VERDICT_MESSAGES.CANCELLED };
    }
    if (reservation.expiresAt && reservation.expiresAt < new Date()) {
      return { verdict: 'EXPIRED', message: VERDICT_MESSAGES.EXPIRED };
    }

    return {
      verdict: 'VALID',
      message: VERDICT_MESSAGES.VALID,
      reservation: {
        id: reservation.id,
        patientName: reservation.patientName,
        patientAge: reservation.patientAge,
        patientSex: reservation.patientSex,
        service: reservation.service,
        product: reservation.product,
        bloodGroup: reservation.bloodGroup,
        quantity: reservation.quantity,
        urgency: reservation.urgency,
        expiresAt: reservation.expiresAt,
        doctor: {
          firstName: reservation.doctor.firstName,
          lastName: reservation.doctor.lastName,
          hospital: reservation.doctor.hospital,
          nationalOrderNo: reservation.doctor.nationalOrderNo,
          phone: reservation.doctor.user.phone,
        },
      },
    };
  }

  private async resolveToken(dto: VerifyQrDto) {
    const include = {
      reservation: { include: { doctor: { include: { user: true } } } },
    } as const;

    if (dto.jws) {
      const payload = this.decode(dto.jws);
      if (!payload) {
        return 'INVALID_SIGNATURE' as const;
      }
      return this.prisma.qrToken.findUnique({ where: { id: payload.jti }, include });
    }
    if (dto.shortCode) {
      return this.prisma.qrToken.findUnique({
        where: { shortCode: dto.shortCode.toUpperCase() },
        include,
      });
    }
    return null;
  }
}
