import { z } from 'zod';

/**
 * Schéma des variables d'environnement (plan d'implémentation §11).
 * L'API refuse de démarrer si la configuration est invalide.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL est requis'),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    /** Origines CORS autorisées, séparées par des virgules. Vide = aucune (mobile natif seulement). */
    CORS_ORIGINS: z.string().default(''),
    APP_TZ: z.string().default('Africa/Porto-Novo'),
    JWT_ACCESS_SECRET: z.string().min(16).default('dev-secret-blood4all-a-changer'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(15),
    /** Clés ES256 (PEM) des QR signés — générées à la volée hors production si absentes. */
    QR_JWS_PRIVATE_KEY: z.string().optional(),
    QR_JWS_PUBLIC_KEY: z.string().optional(),
    /** TTL de prise en charge d'une réservation PENDING par la banque (plan §5.4). */
    RESERVATION_PENDING_TTL_HOURS: z.coerce.number().int().positive().default(2),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET.startsWith('dev-secret')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'Le secret JWT par défaut est interdit en production',
      });
    }
    if (env.NODE_ENV === 'production' && (!env.QR_JWS_PRIVATE_KEY || !env.QR_JWS_PUBLIC_KEY)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['QR_JWS_PRIVATE_KEY'],
        message: 'Les clés QR_JWS sont obligatoires en production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(raw: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration invalide, démarrage refusé :\n${details}`);
  }
  return parsed.data;
}
