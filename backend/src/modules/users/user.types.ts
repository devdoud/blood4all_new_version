import { Prisma } from '@prisma/client';

/** Include standard pour charger un utilisateur avec tous ses profils. */
export const USER_FULL_INCLUDE = {
  doctorProfile: true,
  donorProfile: true,
  bankStaff: { include: { bank: true } },
} satisfies Prisma.UserInclude;

export type UserFull = Prisma.UserGetPayload<{ include: typeof USER_FULL_INCLUDE }>;
