import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomToken, sha256, sixDigitCode } from '../../common/crypto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { newId } from '../../common/ids';
import { ConfigService } from '../../config/config.service';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SafeUser, toSafeUser } from '../users/safe-user.mapper';
import { USER_FULL_INCLUDE } from '../users/user.types';
import { ConfirmPasswordResetDto, LoginDto } from './dto/auth.dto';
import { RegisterBankDto, RegisterDoctorDto, RegisterDonorDto } from './dto/register.dto';

const MAX_FAILED_LOGINS = 5; // EF-M1-03
const LOCK_MINUTES = 15;

// Paramètres Argon2id ≥ recommandations OWASP (checklist sécurité §9 du plan)
const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  // ---------- Inscriptions ----------

  async registerDoctor(dto: RegisterDoctorDto): Promise<SafeUser> {
    // Annexe A.4 : un numéro d'ordre en doublon est un signal fort d'usurpation.
    // Le compte existant est gelé pour enquête et la nouvelle inscription refusée.
    const existing = await this.prisma.doctorProfile.findUnique({
      where: { nationalOrderNo: dto.nationalOrderNo },
    });
    if (existing) {
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: existing.userId },
          data: { status: AccountStatus.SUSPENDED },
        }),
        this.prisma.verificationEvidence.create({
          data: {
            id: newId(),
            doctorId: existing.id,
            kind: 'DUPLICATE_ATTEMPT',
            notes: `Tentative d'inscription en doublon du numéro d'ordre (email: ${dto.email}, téléphone: ${dto.phone})`,
          },
        }),
      ]);
      this.logger.warn(
        `Doublon de numéro d'ordre détecté: ${dto.nationalOrderNo} — compte existant gelé`,
      );
      throw new AppException(
        ErrorCodes.DUPLICATE_ORDER_NO,
        "Ce numéro d'ordre est déjà associé à un compte. Par mesure de sécurité, les comptes concernés sont gelés pour vérification. Contactez le support Blood4All.",
        HttpStatus.CONFLICT,
      );
    }

    await this.ensureContactAvailable(dto.email, dto.phone);
    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const userId = newId();

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          role: Role.DOCTOR,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          status: AccountStatus.PENDING_VALIDATION, // EF-M1-02
        },
      });
      await tx.doctorProfile.create({
        data: {
          id: newId(),
          userId,
          firstName: dto.firstName,
          lastName: dto.lastName,
          hospital: dto.hospital,
          nationalOrderNo: dto.nationalOrderNo,
          trustLevel: 0, // T0 : aucune recherche/réservation avant validation (annexe A.3)
          credentialFileUrl: dto.credentialFileUrl,
        },
      });
      return tx.user.findUniqueOrThrow({ where: { id: userId }, include: USER_FULL_INCLUDE });
    });

    return toSafeUser(user);
  }

  async registerBank(dto: RegisterBankDto): Promise<SafeUser> {
    await this.ensureContactAvailable(dto.email, dto.phone);
    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const userId = newId();
    const bankId = newId();

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.bloodBank.create({
        data: {
          id: bankId,
          name: dto.name,
          address: dto.address,
          latitude: dto.latitude,
          longitude: dto.longitude,
          phone: dto.phone,
          licenseFileUrl: dto.licenseFileUrl,
          status: AccountStatus.PENDING_VALIDATION, // EF-M1-02
        },
      });
      await tx.user.create({
        data: {
          id: userId,
          role: Role.BANK_MANAGER,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          status: AccountStatus.PENDING_VALIDATION,
        },
      });
      await tx.bankStaff.create({
        data: { id: newId(), userId, bankId, isManager: true },
      });
      return tx.user.findUniqueOrThrow({ where: { id: userId }, include: USER_FULL_INCLUDE });
    });

    return toSafeUser(user);
  }

  async registerDonor(dto: RegisterDonorDto): Promise<SafeUser> {
    await this.ensureContactAvailable(dto.email, dto.phone);
    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const userId = newId();

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          role: Role.DONOR,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          status: AccountStatus.ACTIVE, // les donneurs n'exigent pas de validation admin
        },
      });
      await tx.donorProfile.create({
        data: {
          id: newId(),
          userId,
          firstName: dto.firstName,
          lastName: dto.lastName,
          commune: dto.commune,
          declaredGroup: dto.declaredGroup,
          consentAlerts: dto.consentAlerts ?? false,
          sex: dto.sex,
        },
      });
      return tx.user.findUniqueOrThrow({ where: { id: userId }, include: USER_FULL_INCLUDE });
    });

    return toSafeUser(user);
  }

  // ---------- Connexion / session ----------

  async login(dto: LoginDto): Promise<TokenPair & { user: SafeUser }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: USER_FULL_INCLUDE,
    });
    // Message identique quelle que soit la cause : pas d'énumération de comptes.
    if (!user || !user.passwordHash) {
      throw this.invalidCredentials();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppException(
        ErrorCodes.ACCOUNT_LOCKED,
        'Compte temporairement verrouillé après plusieurs échecs. Réessayez dans quelques minutes.',
        HttpStatus.FORBIDDEN,
      );
    }
    if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.REJECTED) {
      throw new AppException(
        ErrorCodes.ACCOUNT_SUSPENDED,
        'Ce compte est suspendu. Contactez le support Blood4All.',
        HttpStatus.FORBIDDEN,
      );
    }

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) {
      const failed = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed,
          lockedUntil:
            failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      throw this.invalidCredentials();
    }

    if (user.failedLogins > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lockedUntil: null },
      });
    }

    const tokens = await this.issueTokens(user.id, user.role);
    return { ...tokens, user: toSafeUser(user) };
  }

  /** Rotation stricte : un refresh token n'est utilisable qu'une fois. */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!stored) {
      throw this.invalidSession();
    }
    if (stored.revokedAt) {
      // Réutilisation d'un jeton déjà consommé = vol probable : on révoque tout.
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      this.logger.warn(
        `Réutilisation de refresh token détectée pour user=${stored.userId} — toutes les sessions révoquées`,
      );
      throw new AppException(
        ErrorCodes.UNAUTHENTICATED,
        'Session invalidée par mesure de sécurité. Veuillez vous reconnecter.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (stored.expiresAt < new Date()) {
      throw this.invalidSession();
    }
    if (
      stored.user.status === AccountStatus.SUSPENDED ||
      stored.user.status === AccountStatus.REJECTED
    ) {
      throw new AppException(
        ErrorCodes.ACCOUNT_SUSPENDED,
        'Ce compte est suspendu. Contactez le support Blood4All.',
        HttpStatus.FORBIDDEN,
      );
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    return this.issueTokens(stored.userId, stored.user.role);
  }

  /** Révoque le refresh token présenté (déconnexion de cette session). */
  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ---------- Réinitialisation de mot de passe ----------

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      return; // réponse identique que le compte existe ou non
    }
    const code = sixDigitCode();
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() }, // invalide les codes précédents
      }),
      this.prisma.passwordResetToken.create({
        data: {
          id: newId(),
          userId: user.id,
          tokenHash: sha256(code),
          expiresAt: new Date(Date.now() + this.config.env.PASSWORD_RESET_TTL_MINUTES * 60_000),
        },
      }),
    ]);
    await this.mail.sendPasswordResetCode(email, code);
  }

  async confirmPasswordReset(dto: ConfirmPasswordResetDto): Promise<void> {
    const genericError = new AppException(
      ErrorCodes.VALIDATION_ERROR,
      'Code invalide ou expiré.',
      HttpStatus.BAD_REQUEST,
    );
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      throw genericError;
    }
    const token = await this.prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        tokenHash: sha256(dto.code),
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!token) {
      throw genericError;
    }

    const passwordHash = await argon2.hash(dto.newPassword, ARGON2_OPTIONS);
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({
        where: { id: token.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, failedLogins: 0, lockedUntil: null },
      }),
      // Changement de mot de passe = toutes les sessions existantes tombent.
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  // ---------- Interne ----------

  private async issueTokens(userId: string, role: Role): Promise<TokenPair> {
    const accessToken = await this.jwtService.signAsync({ sub: userId, role });
    const refreshToken = randomToken();
    await this.prisma.refreshToken.create({
      data: {
        id: newId(),
        userId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.config.env.REFRESH_TTL_DAYS * 24 * 3600_000),
      },
    });
    return { accessToken, refreshToken };
  }

  private async ensureContactAvailable(email: string, phone: string): Promise<void> {
    const conflict = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
      select: { id: true },
    });
    if (conflict) {
      throw new AppException(
        ErrorCodes.CONFLICT,
        'Un compte existe déjà avec cet email ou ce numéro de téléphone.',
        HttpStatus.CONFLICT,
      );
    }
  }

  private invalidCredentials(): AppException {
    return new AppException(
      ErrorCodes.INVALID_CREDENTIALS,
      'Identifiants incorrects.',
      HttpStatus.UNAUTHORIZED,
    );
  }

  private invalidSession(): AppException {
    return new AppException(
      ErrorCodes.UNAUTHENTICATED,
      'Session expirée ou invalide. Veuillez vous reconnecter.',
      HttpStatus.UNAUTHORIZED,
    );
  }
}
