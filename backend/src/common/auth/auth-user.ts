import { AccountStatus, Role } from '@prisma/client';

/**
 * Utilisateur authentifié attaché à la requête par JwtAuthGuard.
 * Chargé depuis la base à chaque requête : le statut et le niveau de confiance
 * sont donc toujours frais (une suspension prend effet immédiatement).
 */
export interface AuthUser {
  id: string;
  role: Role;
  status: AccountStatus;
  doctor: {
    profileId: string;
    trustLevel: number;
    reservationSuspended: boolean;
  } | null;
  bank: {
    bankId: string;
    isManager: boolean;
  } | null;
  donorProfileId: string | null;
}

export interface RequestWithUser {
  user?: AuthUser;
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string>;
}
