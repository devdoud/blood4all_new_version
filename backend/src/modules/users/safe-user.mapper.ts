import { AccountStatus, BloodGroup, Role } from '@prisma/client';
import { UserFull } from './user.types';

/**
 * DTO de sortie explicite (ENF-SEC-04) : liste blanche de champs.
 * `passwordHash`, jetons et compteurs internes ne sortent JAMAIS d'ici.
 */
export interface SafeUser {
  id: string;
  role: Role;
  status: AccountStatus;
  email: string | null;
  phone: string;
  doctorProfile: {
    firstName: string;
    lastName: string;
    hospital: string;
    nationalOrderNo: string;
    trustLevel: number;
  } | null;
  bank: {
    id: string;
    name: string;
    address: string;
    status: AccountStatus;
    isManager: boolean;
  } | null;
  donorProfile: {
    firstName: string;
    lastName: string;
    commune: string;
    declaredGroup: BloodGroup | null;
    confirmedGroup: BloodGroup | null;
    consentAlerts: boolean;
    consentCommunity: boolean;
  } | null;
}

export function toSafeUser(user: UserFull): SafeUser {
  return {
    id: user.id,
    role: user.role,
    status: user.status,
    email: user.email,
    phone: user.phone,
    doctorProfile: user.doctorProfile
      ? {
          firstName: user.doctorProfile.firstName,
          lastName: user.doctorProfile.lastName,
          hospital: user.doctorProfile.hospital,
          nationalOrderNo: user.doctorProfile.nationalOrderNo,
          trustLevel: user.doctorProfile.trustLevel,
        }
      : null,
    bank: user.bankStaff
      ? {
          id: user.bankStaff.bank.id,
          name: user.bankStaff.bank.name,
          address: user.bankStaff.bank.address,
          status: user.bankStaff.bank.status,
          isManager: user.bankStaff.isManager,
        }
      : null,
    donorProfile: user.donorProfile
      ? {
          firstName: user.donorProfile.firstName,
          lastName: user.donorProfile.lastName,
          commune: user.donorProfile.commune,
          declaredGroup: user.donorProfile.declaredGroup,
          confirmedGroup: user.donorProfile.confirmedGroup,
          consentAlerts: user.donorProfile.consentAlerts,
          consentCommunity: user.donorProfile.consentCommunity,
        }
      : null,
  };
}
