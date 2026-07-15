# Blood4All — Backend (NestJS)

API de la plateforme Blood4All V2. Spécifications : `../docs/PLAN_IMPLEMENTATION.md` · Suivi : `../docs/SUIVI_IMPLEMENTATION.md`.

## Démarrage local

```bash
# 1. Dépendances d'infrastructure (PostgreSQL+PostGIS, Redis, Mailpit)
docker-compose up -d          # depuis la racine du repo

# 2. Installation
cd backend
npm install
cp .env.example .env

# 3. Base de données (à partir du lot B1)
npx prisma migrate dev

# 4. Lancement
npm run start:dev             # API sur http://localhost:3000
```

- Swagger : http://localhost:3000/api/docs (hors production)
- Liveness : `GET /healthz` · Readiness : `GET /readyz`
- Routes métier : préfixe `/api/v1`

## Commandes

| Commande | Rôle |
|---|---|
| `npm run test` | tests unitaires |
| `npm run test:e2e` | tests bout-en-bout |
| `npm run test:cov` | couverture |
| `npm run lint` / `npm run format` | qualité |
| `npm run prisma:migrate` | migration de développement |

## Conventions

- Enveloppe d'erreur unique : `{ "error": { "code", "message", "details" } }` — codes stables (`src/common/errors/error-codes.ts`).
- Aucune logique métier dans les contrôleurs ; les règles pures vivent dans `src/domain/`.
- DTO de sortie explicites — jamais d'entité Prisma renvoyée telle quelle.
- Textes utilisateur en français ; identifiants de code en anglais.
