# Plan d'implémentation technique — Blood4All V2

**Spécification exécutable pour l'implémentation du backend, du frontend mobile, de la console admin et des tests**

| | |
|---|---|
| **Version** | 1.0 |
| **Date** | 9 juillet 2026 |
| **Sources de vérité fonctionnelles** | `CAHIER_DES_CHARGES.md` (Volet 1) · `CAHIER_DES_CHARGES_DONNEURS.md` (Volet 2) |
| **Audience** | Développeurs et agents d'implémentation IA (ex. Claude Opus 4.8) |

---

## 0. Instructions à l'agent d'implémentation

Ce document est le **contrat technique**. Règles de travail :

1. **Ordre d'exécution** : suivre le plan d'exécution du §12 épic par épic, dans l'ordre. Ne jamais commencer une tâche dont les dépendances ne sont pas terminées.
2. **Une PR par tâche** (ou petit groupe cohérent de tâches d'un même épic). Branche `feat/T-XXX-description-courte` depuis `develop`.
3. **Definition of Done d'une tâche** : code conforme au présent document + tests listés écrits et verts + lint/typecheck sans erreur + critères d'acceptation de la tâche vérifiés. Ne pas passer à la tâche suivante avant.
4. **En cas d'ambiguïté** : (a) chercher la réponse dans les cahiers des charges ; (b) sinon appliquer la convention la plus simple cohérente avec ce document et **consigner la décision** dans `docs/DECISIONS.md` (format : date, question, décision, motif).
5. **Ne jamais** : désactiver la validation TLS, journaliser un secret ou un mot de passe, exposer un champ sensible dans un DTO de sortie, contourner une garde de machine à états, ni écrire de logique métier dans un contrôleur ou un widget.
6. Les identifiants de code (variables, tables, routes) sont **en anglais** ; les textes visibles par l'utilisateur sont **en français** et centralisés (i18n, §7.8).
7. Toute exigence citée (ex. `EF-M4-06`, `ENF-ETH-04`) renvoie aux cahiers des charges ; le code doit y rester traçable (mentionner la référence dans la description de PR).

---

## 1. Décisions techniques arrêtées

| Domaine | Choix | Version cible |
|---|---|---|
| Backend | Node.js + **NestJS** + TypeScript strict | Node 22 LTS, NestJS 11, TS 5.x |
| ORM / BDD | **Prisma** + **PostgreSQL** + extension **PostGIS** | Prisma 6, PostgreSQL 16 |
| Cache / files / jobs | **Redis** + **BullMQ** | Redis 7 |
| Mobile | **Flutter** / Dart 3, architecture feature-first | Dernière stable |
| État mobile | **Riverpod** (avec génération `riverpod_generator`) | v3 |
| Navigation mobile | **go_router** | Dernière stable |
| HTTP mobile | **Dio** (client unique, intercepteurs) | v5 |
| Modèles mobile | **freezed** + **json_serializable** | Dernières stables |
| Carte | **flutter_map** (OpenStreetMap) + **geolocator** | Dernières stables |
| Scan / QR | **mobile_scanner** / **qr_flutter** | Dernières stables |
| Console admin | **React 19 + Vite + TypeScript + TanStack Query + Tailwind** | Dernières stables |
| Auth | JWT access (15 min, HS256) + refresh opaque rotatif hashé en base ; mots de passe **Argon2id** | — |
| QR réservation | **JWS ES256** (paire de clés serveur), payload minimal (§5.4) | — |
| Push | Firebase Cloud Messaging (`firebase_messaging`) | — |
| SMS | Abstraction `SmsChannel` ; implémentation mock en dev, fournisseur réel branché en staging | — |
| Tests backend | **Jest** + Supertest + **Testcontainers** (PostgreSQL/Redis réels) | — |
| Tests mobile | `flutter_test` + **mocktail** ; intégration via `integration_test` | — |
| CI/CD | GitHub Actions (§10) | — |
| IDs | **UUID v7** partout (tri chronologique naturel) | — |
| Dates | ISO 8601, stockage et API en **UTC** ; affichage local côté client | — |

---

## 2. Organisation du monorepo

```
blood4all/
├── apps/
│   ├── api/                 # NestJS — backend
│   ├── mobile/              # Flutter — application mobile
│   └── admin/               # React — console d'administration
├── docs/                    # Cahiers des charges, ce plan, DECISIONS.md
├── docker-compose.yml       # postgres+postgis, redis, mailpit (emails dev)
├── .github/workflows/       # ci-api.yml, ci-mobile.yml, ci-admin.yml, deploy.yml
└── README.md                # démarrage local en < 10 commandes
```

`docker-compose up` doit suffire pour lancer les dépendances locales. L'API expose Swagger sur `/api/docs` (désactivé en production).

---

## 3. Backend — structure et conventions

### 3.1 Modules NestJS

```
apps/api/src/
├── main.ts                  # bootstrap: helmet, CORS, validation pipe globale, versioning /api/v1
├── app.module.ts
├── common/                  # décorateurs (@CurrentUser, @Roles), guards, filtres d'erreurs,
│   │                        # intercepteur d'audit, pagination, types partagés
├── config/                  # config typée (zod), pas d'accès direct à process.env ailleurs
├── prisma/                  # PrismaService + migrations + seed.ts
├── domain/                  # ⚠ LOGIQUE MÉTIER PURE, sans dépendance Nest/Prisma (§5)
│   ├── compatibility/       #   matrices ABO/RhD par produit
│   ├── eligibility/         #   fenêtres d'éligibilité donneur
│   ├── reservation-fsm/     #   machine à états réservation
│   └── donor-lifecycle/     #   machine à états donneur
├── modules/
│   ├── auth/                # E1 — register, login, refresh, logout, reset
│   ├── users/               # E1 — profils, validation admin
│   ├── banks/               # E2 — banques, agents
│   ├── stock/               # E2 — lots, mouvements, seuils
│   ├── search/              # E3 — recherche + géo
│   ├── reservations/        # E4 — cycle de vie + retrait
│   ├── qr/                  # E4 — signature/vérification JWS
│   ├── audit/               # E5 — journal append-only
│   ├── notifications/       # E5 — canaux push/SMS/in-app
│   ├── admin/               # E6 — validation comptes, stats
│   ├── donors/              # E7 — profils, éligibilité, carnet
│   ├── donations/           # E7 — enregistrement des dons (côté banque)
│   ├── appointments/        # E7 — rendez-vous
│   ├── solicitation/        # E8 — moteur central de sollicitation (§5.6)
│   ├── tension-alerts/      # E8 — alertes de tension
│   ├── recognition/         # E8 — badges, jalons
│   ├── communities/         # E9 — communautés, défis
│   ├── referrals/           # E9 — parrainage
│   ├── impact/              # E9 — boucle d'impact
│   └── content/             # E8 — contenus éducatifs
└── jobs/                    # processeurs BullMQ (§5.7)
```

**Règle d'architecture** : `domain/` ne dépend de rien (fonctions pures, testables sans base). Les modules orchestrent : contrôleur → service → (domain + Prisma). Aucun accès Prisma depuis un contrôleur.

### 3.2 Conventions API

- Préfixe : `/api/v1`. Authentification : header `Authorization: Bearer <access>` sur toute route hors `auth/*` et santé (`/healthz`).
- **Enveloppe d'erreur unique** (filtre global) :

```json
{ "error": { "code": "RESERVATION_EXPIRED", "message": "Cette réservation a expiré.", "details": {} } }
```

Codes en SCREAMING_SNAKE_CASE, stables (contrat client). HTTP : 400 validation, 401 non authentifié, 403 interdit, 404 introuvable, 409 conflit d'état (transitions FSM invalides), 429 rate limit.

- **Pagination** : `?page=1&limit=20` → réponse `{ "data": [...], "meta": { "page": 1, "limit": 20, "total": 143 } }`.
- **Validation** : `class-validator` sur tous les DTO d'entrée ; `whitelist: true, forbidNonWhitelisted: true`.
- **DTO de sortie explicites** (ENF-SEC-04) : jamais de retour direct d'entité Prisma. Un mapper par module. Interdits absolus en sortie : `passwordHash`, jetons d'autrui, réponses de questionnaire.
- **Rate limiting** (`@nestjs/throttler`) : `auth/*` 5 req/min/IP ; `search` 30 req/min/utilisateur (ENF-SEC-08).

### 3.3 RBAC et propriété des ressources

Deux guards composés :

1. `RolesGuard` — `@Roles('BANK_AGENT', 'BANK_MANAGER')` sur les routes.
2. `OwnershipGuard` — vérifie en base que la ressource appartient au périmètre de l'appelant : un agent n'agit que sur **sa** banque (`bankStaff.bankId === params.bankId`), un médecin ne lit que **ses** réservations, un donneur que **son** profil. Toute violation → 403 + entrée d'audit `ACCESS_DENIED`.

Matrice de référence (extrait — à compléter au fil des épics dans `docs/rbac-matrix.md`) :

| Ressource | DOCTOR | BANK_AGENT | BANK_MANAGER | DONOR | ADMIN |
|---|---|---|---|---|---|
| `POST /search/blood` | ✔ | — | — | — | — |
| `POST /reservations` | ✔ | — | — | — | — |
| `confirm/refuse/withdraw` réservation | — | ✔ (sa banque) | ✔ (sa banque) | — | — |
| CRUD stock | — | ✔ (sa banque) | ✔ (sa banque) | — | lecture |
| Seuils, exports banque | — | — | ✔ (sa banque) | — | ✔ |
| `POST /banks/{id}/donations` | — | ✔ (sa banque) | ✔ | — | — |
| Validation des comptes | — | — | — | — | ✔ |
| `GET /banks/nearby` | ✔ | ✔ | ✔ | ✔ | ✔ |

---

## 4. Schéma de données (Prisma — cible complète)

Le schéma ci-dessous est la **cible finale** ; chaque épic ajoute ses tables par migration dédiée (`prisma migrate dev --name exx_description`). Champs de traçabilité implicites sur toutes les tables : `id (uuid v7)`, `createdAt`, `updatedAt`.

```prisma
// ---------- ENUMS ----------
enum Role            { DOCTOR BANK_AGENT BANK_MANAGER DONOR ADMIN }
enum AccountStatus   { PENDING_VALIDATION ACTIVE SUSPENDED REJECTED }
enum BloodGroup      { A_POS A_NEG B_POS B_NEG O_POS O_NEG AB_POS AB_NEG }
enum ProductType     { CGR PFC CP ST }
enum LotStatus       { AVAILABLE EXPIRED DEPLETED WITHDRAWN }
enum ReservationStatus { PENDING CONFIRMED WITHDRAWN EXPIRED CANCELLED REFUSED }
enum UrgencyLevel    { IMMEDIATE_VITAL VITAL RELATIVE }
enum MovementType    { ENTRY LOCAL_USE TRANSFER DESTRUCTION RESERVATION_WITHDRAWAL ADJUSTMENT EXPIRY }
enum DonationType    { VOLUNTARY REPLACEMENT }
enum DonationOutcome { COLLECTED DEFERRED_TEMP DEFERRED_PERM }
enum DonorState      { REGISTERED FIRST_TIME REGULAR PAUSED INACTIVE PERM_DEFERRED }
enum AppointmentStatus { SCHEDULED HONORED MISSED CANCELLED }
enum AlertStatus     { ACTIVE RESOLVED EXPIRED }
enum AcquisitionChannel { ORGANIC REPLACEMENT_CONVERT REFERRAL ALERT CAMPAIGN SMS_IMPORT }
enum NotifChannel    { PUSH SMS IN_APP }

// ---------- COMPTES ----------
model User {
  id           String        @id
  role         Role
  email        String?       @unique          // null pour donneur SMS
  phone        String        @unique
  passwordHash String?                        // null pour donneur SMS
  status       AccountStatus @default(PENDING_VALIDATION)
  doctorProfile DoctorProfile?
  bankStaff     BankStaff?
  donorProfile  DonorProfile?
  refreshTokens RefreshToken[]
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt
}

model RefreshToken {           // rotation : un jeton = un usage
  id        String   @id
  userId    String
  tokenHash String   @unique   // sha256 du jeton opaque
  expiresAt DateTime
  revokedAt DateTime?
  user      User     @relation(fields: [userId], references: [id])
}

model DoctorProfile {
  id               String  @id
  userId           String  @unique
  firstName        String
  lastName         String
  hospital         String
  nationalOrderNo  String  @unique            // doublon = gel des 2 comptes (annexe A.4)
  trustLevel       Int     @default(0)        // 0=T0, 1=T1, 2=T2 (annexe A.3 du CdC)
  reverifyDueAt    DateTime?                  // re-vérification annuelle (EF-M1-09)
  reservationSuspended Boolean @default(false) // suspension auto sur signaux (annexe A.6)
  evidences        VerificationEvidence[]
  user             User    @relation(fields: [userId], references: [id])
}

model VerificationEvidence {     // faisceau de preuves, checklist annexe A.4
  id         String    @id
  doctorId   String
  kind       String    // "ORDER_CARD" | "NATIONAL_ID" | "ONMB_TABLE_MATCH" |
                       // "HOSPITAL_CALLBACK" | "HOSPITAL_LIST" | "HISTORY_PROMOTION"
  fileUrl    String?
  notes      String?
  verifiedBy String?   // userId de l'admin vérificateur — chaque coche est journalisée
  verifiedAt DateTime?
  doctor     DoctorProfile @relation(fields: [doctorId], references: [id])
}

model ReservationFlag {          // signalement banque (EF-M1-10)
  id            String @id
  reservationId String
  bankId        String
  reporterId    String  // userId de l'agent
  reason        String
  resolvedAt    DateTime?
  @@unique([reservationId, bankId])   // 1 signalement par banque et par réservation
}

model BloodBank {
  id                 String  @id
  name               String
  address            String
  latitude           Float
  longitude          Float
  // migration SQL : colonne générée geog GEOGRAPHY(Point) + index GIST (§5.3)
  phone              String
  licenseFileUrl     String
  openingHours       Json                      // { mon: [["08:00","18:00"]], ... }
  reservationTtlHours Int    @default(12)      // EF-M4-04
  status             AccountStatus @default(PENDING_VALIDATION)
  staff              BankStaff[]
  lots               StockLot[]
  thresholds         StockThreshold[]
}

model BankStaff {
  id      String @id
  userId  String @unique
  bankId  String
  isManager Boolean @default(false)
  user    User      @relation(fields: [userId], references: [id])
  bank    BloodBank @relation(fields: [bankId], references: [id])
}

// ---------- STOCK (E2) ----------
model ProductConfig {            // référentiel administrable (EF-M8-04)
  product        ProductType @id
  shelfLifeDays  Int          // CGR 42, PFC 365, CP 5, ST 35
  label          String
}

model StockLot {
  id             String      @id
  bankId         String
  product        ProductType
  bloodGroup     BloodGroup
  quantity       Int          // poches physiques restantes
  collectedAt    DateTime
  expiresAt      DateTime     // proposé = collectedAt + shelfLifeDays, modifiable
  status         LotStatus    @default(AVAILABLE)
  donationId     String?      // EF-M11-01, rattachement optionnel
  bank           BloodBank    @relation(fields: [bankId], references: [id])
  movements      StockMovement[]
  reservedItems  ReservationItem[]
  @@index([bankId, product, bloodGroup, status, expiresAt])
}

model StockMovement {            // journal des mouvements (EF-M2-08)
  id        String       @id
  lotId     String
  type      MovementType
  delta     Int           // négatif pour une sortie
  reason    String?
  actorId   String        // userId
  lot       StockLot @relation(fields: [lotId], references: [id])
}

model StockThreshold {           // EF-M2-04
  id         String     @id
  bankId     String
  bloodGroup BloodGroup
  product    ProductType
  minUnits   Int
  bank       BloodBank @relation(fields: [bankId], references: [id])
  @@unique([bankId, bloodGroup, product])
}

// ---------- RÉSERVATIONS (E4) ----------
model Reservation {
  id            String            @id
  doctorId      String            // DoctorProfile.id
  bankId        String
  patientName   String
  patientAge    Int
  patientSex    String            // "M" | "F"
  service       String?
  product       ProductType
  bloodGroup    BloodGroup        // groupe DU PATIENT
  quantity      Int
  urgency       UrgencyLevel
  status        ReservationStatus @default(PENDING)
  expiresAt     DateTime?         // fixé à la confirmation
  refusalReason String?
  items         ReservationItem[]
  qrTokens      QrToken[]
  events        ReservationEvent[]
  @@index([bankId, status])
  @@index([doctorId])
}

model ReservationItem {           // allocation FEFO (§5.2)
  id            String @id
  reservationId String
  lotId         String
  quantity      Int
  reservation   Reservation @relation(fields: [reservationId], references: [id])
  lot           StockLot    @relation(fields: [lotId], references: [id])
}

model ReservationEvent {          // chronologie EF-M5-02
  id            String   @id
  reservationId String
  fromStatus    ReservationStatus?
  toStatus      ReservationStatus
  actorId       String?           // null = système (expiration)
  reservation   Reservation @relation(fields: [reservationId], references: [id])
}

model QrToken {
  id            String    @id      // = jti du JWS (anti-rejeu)
  reservationId String
  usedAt        DateTime?
  reservation   Reservation @relation(fields: [reservationId], references: [id])
}

// ---------- DONNEURS (E7+) ----------
model DonorProfile {
  id                 String       @id
  userId             String?      @unique     // null = donneur SMS (M15)
  firstName          String
  lastName           String
  declaredGroup      BloodGroup?
  confirmedGroup     BloodGroup?              // posé par la banque au 1er don
  commune            String
  latitude           Float?                   // approximatif, pour ciblage
  longitude          Float?
  state              DonorState   @default(REGISTERED)
  nextEligibleAt     DateTime?
  deferredUntil      DateTime?
  acquisition        AcquisitionChannel @default(ORGANIC)
  consentAlerts      Boolean      @default(false)   // ENF-ETH-05 (a)
  consentCommunity   Boolean      @default(false)   // ENF-ETH-05 (b)
  smsOnly            Boolean      @default(false)
  user               User?        @relation(fields: [userId], references: [id])
  donations          Donation[]
  appointments       Appointment[]
  badges             DonorBadge[]
}

model Donation {
  id         String          @id
  donorId    String
  bankId     String
  type       DonationType
  outcome    DonationOutcome
  donatedAt  DateTime
  returnDate DateTime?       // si DEFERRED_TEMP
  donor      DonorProfile @relation(fields: [donorId], references: [id])
}

model Appointment {
  id         String   @id
  donorId    String
  bankId     String?
  campaignId String?
  slotAt     DateTime
  status     AppointmentStatus @default(SCHEDULED)
  origin     String            // "alert" | "campaign" | "spontaneous"
  donor      DonorProfile @relation(fields: [donorId], references: [id])
}

model TensionAlert {
  id          String      @id
  bankId      String?     // null = alerte de zone
  bloodGroup  BloodGroup
  product     ProductType
  targetUnits Int
  collectedUnits Int      @default(0)
  radiusKm    Int         @default(25)
  status      AlertStatus @default(ACTIVE)
  expiresAt   DateTime
}

model SolicitationLog {            // support quota ENF-ETH-04
  id       String   @id
  donorId  String
  kind     String   // "tension_alert" | "reactivation" | "eligibility"
  sentAt   DateTime @default(now())
  @@index([donorId, kind, sentAt])
}

model Badge      { id String @id; code String @unique; label String; }
model DonorBadge { id String @id; donorId String; badgeId String; @@unique([donorId, badgeId]) }

model Community  { id String @id; name String; kind String; optInRequired Boolean @default(true) }
model CommunityMember { id String @id; communityId String; donorId String; alias String?; @@unique([communityId, donorId]) }
model Challenge  { id String @id; communityIds String[]; startsAt DateTime; endsAt DateTime; targetUnits Int }

model Referral   { id String @id; referrerDonorId String; code String @unique; refereeDonorId String?; firstDonationAt DateTime? }

model ImpactEvent {                // E9 — boucle d'impact
  id         String   @id
  donationId String
  lotId      String
  kind       String   // "QUALIFIED" | "DELIVERED"
  notifiedAt DateTime?
}

model Campaign {
  id       String   @id
  bankId   String
  title    String
  location String
  latitude Float
  longitude Float
  startsAt DateTime
  endsAt   DateTime
  targetUnits Int?
  communityId String?
}

model ContentArticle { id String @id; category String; title String; body String; published Boolean @default(false) }

model Notification {
  id        String      @id
  userId    String
  type      String
  title     String
  body      String
  channel   NotifChannel
  readAt    DateTime?
  data      Json?
  @@index([userId, readAt])
}

model AuditLog {                   // append-only : AUCUN update/delete applicatif
  id        String   @id
  actorId   String?  // null = système
  action    String   // "STOCK_ENTRY", "RESERVATION_CONFIRMED", "ACCESS_DENIED", ...
  entity    String
  entityId  String
  before    Json?
  after     Json?
  ip        String?
  createdAt DateTime @default(now())
  @@index([entity, entityId])
}
```

**Migration PostGIS** (SQL manuel dans la migration de E3) :

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
ALTER TABLE "BloodBank" ADD COLUMN geog geography(Point,4326)
  GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(longitude, latitude),4326)::geography) STORED;
CREATE INDEX bloodbank_geog_idx ON "BloodBank" USING GIST (geog);
```

Les requêtes de proximité passent par `prisma.$queryRaw` avec `ST_DWithin` / `ST_Distance`.

---

## 5. Spécifications métier détaillées

### 5.1 Compatibilité sanguine — `domain/compatibility`

```ts
type BloodGroup = 'A_POS'|'A_NEG'|'B_POS'|'B_NEG'|'O_POS'|'O_NEG'|'AB_POS'|'AB_NEG';
type ProductType = 'CGR'|'PFC'|'CP'|'ST';

/** Groupes de POCHE compatibles pour un RECEVEUR donné, ordonnés :
 *  iso-groupe d'abord, puis compatibles du plus proche au plus rare. */
function compatibleGroups(recipient: BloodGroup, product: ProductType): BloodGroup[];
```

Règles (source : Volet 1 §6.2) :
- **CGR et ST** : matrice globules rouges. Ex. `compatibleGroups('A_POS','CGR')` → `['A_POS','A_NEG','O_POS','O_NEG']`. `O_NEG` est compatible avec tous les receveurs ; `AB_POS` reçoit tout.
- **PFC (plasma)** : matrice **inversée** — `AB` donneur universel de plasma, `O` receveur universel. Ex. `compatibleGroups('O_POS','PFC')` → `['O_POS','O_NEG','A_POS','A_NEG','B_POS','B_NEG','AB_POS','AB_NEG']` ; `compatibleGroups('AB_NEG','PFC')` → `['AB_NEG','AB_POS']` (le RhD est indifférent pour le plasma : conserver néanmoins l'ordre iso d'abord).
- **CP (plaquettes)** : iso-groupe recommandé en premier, puis règles plasma en compatibilité secondaire ; le résultat de recherche marque les non-iso `secondary: true`.

L'API de recherche renvoie chaque résultat avec `isoGroup: boolean` afin que l'UI distingue « groupe exact » / « compatible » (EF-M3-02).

**Tests exigés** (unitaires, table-driven) : les 8 receveurs × CGR (64 assertions depuis la matrice du CdC), les 8 × PFC, propriétés (« O− ∈ compatibles(r, CGR) ∀r », « iso-groupe toujours premier »), rejet d'entrées invalides.

### 5.2 Allocation de stock — FEFO

À la création d'une réservation : sélectionner les lots `AVAILABLE` de la banque cible, du produit et du groupe **demandé par le médecin** (le médecin choisit un groupe précis dans les résultats), avec `expiresAt > now() + 24h` (Volet 1 §6.4), triés par `expiresAt ASC` (**First-Expired-First-Out**), et créer des `ReservationItem` jusqu'à couvrir `quantity`. Toute l'opération est **une transaction sérialisable** ; si le stock disponible est insuffisant au moment de la transaction → 409 `INSUFFICIENT_STOCK`.

**Stock disponible** d'un couple (banque, produit, groupe) = Σ `quantity` des lots `AVAILABLE` non périmés − Σ `ReservationItem.quantity` des réservations `PENDING`/`CONFIRMED`. Implémenter dans une vue SQL ou une requête agrégée unique — jamais en itérant en mémoire.

### 5.3 Recherche et proximité (E3)

`POST /api/v1/search/blood`

```json
// Requête
{ "patientGroup": "A_POS", "product": "CGR", "quantity": 2,
  "lat": 6.3703, "lng": 2.3912, "radiusKm": 25, "urgency": "VITAL" }
// Réponse
{ "data": [ { "bankId": "…", "name": "CNTS Cotonou", "distanceKm": 3.2,
   "latitude": 6.36, "longitude": 2.42, "phone": "+229…",
   "availability": [ { "group": "A_POS", "isoGroup": true,  "units": 6 },
                     { "group": "O_NEG", "isoGroup": false, "units": 2 } ] } ] }
```

Algorithme : (1) `compatibleGroups(patientGroup, product)` ; (2) requête PostGIS : banques `ACTIVE` dans le rayon, jointes au stock disponible (§5.2) sur ces groupes, `HAVING` total ≥ 1 ; (3) tri par distance ; (4) si vide → réponse vide + le client propose l'abonnement à une alerte (EF-M3-05). `GET /api/v1/banks/nearby?lat&lng&radius` renvoie les banques (sans stock) pour la carte.

### 5.4 Machine à états réservation — `domain/reservation-fsm`

| De | Événement | Garde | Vers | Effets (dans la même transaction) |
|---|---|---|---|---|
| — | `create` (médecin) | stock dispo suffisant ; compte ACTIVE ; **trustLevel ≥ 1 ; non suspendu ; plafonds respectés (§5.9)** | PENDING | allocation FEFO ; notif banque ; audit ; **si urgency=IMMEDIATE_VITAL ET trustLevel = 2 ET dans les plafonds → enchaîner `confirm` automatique** (EF-M4-03) |
| PENDING | `confirm` (agent de la banque) | — | CONFIRMED | `expiresAt = now() + bank.reservationTtlHours` ; émission QrToken (§5.5) ; notif médecin |
| PENDING | `refuse` (agent) | motif non vide | REFUSED | libération des items ; notif médecin avec motif |
| PENDING/CONFIRMED | `cancel` (médecin propriétaire) | — | CANCELLED | libération des items ; notif banque |
| PENDING/CONFIRMED | `expire` (job système) | `now() > expiresAt` (PENDING : TTL de prise en charge = 2 h, param.) | EXPIRED | libération ; notifs des deux parties |
| CONFIRMED | `withdraw` (agent, via scan vérifié) | QrToken valide et non utilisé ; réservation non expirée | WITHDRAWN | décrément physique des lots (`StockMovement RESERVATION_WITHDRAWAL`) ; `QrToken.usedAt = now()` ; notif médecin ; déclenchement ImpactEvents (E9) |

Toute autre transition → 409 `INVALID_TRANSITION`. Chaque transition écrit un `ReservationEvent` + `AuditLog`. La FSM est une fonction pure `transition(current, event, ctx) → { next, effects[] }` ; le service exécute les effets.

**Tests exigés** : chaque transition valide ; chaque transition invalide rejetée ; expiration libère exactement les quantités allouées ; confirmation automatique en urgence vitale ; concurrence (deux `withdraw` simultanés → un seul passe, l'autre 409).

### 5.5 QR de retrait — module `qr` (EF-M4-06)

- **Payload JWS (ES256)** : `{ "jti": "<QrToken.id>", "rid": "<reservationId>", "iat": …, "exp": <reservation.expiresAt> }`. **Rien d'autre** — aucune donnée patient dans le QR.
- Le mobile affiche le JWS encodé en QR + un **code court de secours** = 8 premiers caractères du `jti` en Crockford base32, saisissable manuellement (`POST /qr/verify` accepte `{ jws }` ou `{ shortCode }`).
- `POST /api/v1/qr/verify` (rôle banque, OwnershipGuard sur la banque de la réservation) : vérifie signature → charge le QrToken → contrôle `usedAt IS NULL` et statut CONFIRMED non expiré → renvoie les détails complets (patient, produit, quantité, médecin) + `verdict: "VALID"`. Sinon `verdict: "ALREADY_USED" | "EXPIRED" | "INVALID_SIGNATURE" | "NOT_FOUND"` avec message utilisateur en français. La **confirmation du retrait** est un second appel explicite `POST /reservations/{id}/withdraw` (deux gestes côté agent, conformément au parcours).
- Clés : paire ES256 en variables d'environnement (`QR_JWS_PRIVATE_KEY`, `QR_JWS_PUBLIC_KEY`), `kid` dans l'en-tête pour rotation future.

**Tests** : signature falsifiée rejetée ; double usage rejeté ; expiré rejeté ; code court équivalent au JWS ; le payload ne contient aucun champ patient (test d'inspection).

### 5.6 Moteur de sollicitation (E8 — ENF-ETH-04, §8.2 Volet 2)

**Point de passage obligatoire** de toute notification à un donneur (hors transactionnel : rappels de RDV pris, notifications d'impact, réponses à ses actions).

```
solicit(donorIds, kind, payload):
  pour chaque donneur:
    1. état ≠ PERM_DEFERRED  (sinon skip)
    2. consentement requis pour `kind` présent (consentAlerts)  (sinon skip)
    3. si kind='tension_alert': count(SolicitationLog, donor, 'tension_alert', 30 jours) < 2  (sinon skip)
       si kind='reactivation' : count(…, 90 jours) < 1
    4. arbitrage: s'il existe une alerte plus critique en attente pour ce donneur → ne garder que la plus critique
    5. heures de silence 21h–7h (Africa/Porto-Novo) → différer à 7h
    6. envoyer via NotificationService (push → repli SMS si échec et kind critique)
    7. écrire SolicitationLog
```

**Tests** : quota respecté (3ᵉ alerte du mois non envoyée), silence différé, donneur non consentant jamais sollicité, PERM_DEFERRED jamais sollicité, log écrit exactement une fois par envoi.

### 5.7 Jobs planifiés (BullMQ, tous **idempotents**)

| Job | Fréquence | Action |
|---|---|---|
| `reservation.expire` | chaque minute | transitions `expire` (§5.4) |
| `lot.expire` | chaque heure | lots `expiresAt < now()` → `EXPIRED` + mouvement `EXPIRY` + notif banque (EF-M2-06) |
| `stock.threshold-check` | à chaque mouvement (événement) + balayage horaire | sous seuil → créer/mettre à jour `TensionAlert` + notif gestionnaire (EF-M2-04, EF-M9-01) |
| `alert.resolve` | chaque heure | stock revenu au-dessus du seuil → `RESOLVED` + remerciement collectif (EF-M9-06) |
| `donor.eligibility-reminder` | quotidien 9 h locale | `nextEligibleAt` atteint → notification via moteur de sollicitation (EF-M7-03) |
| `donor.lifecycle-sweep` | quotidien | REGULAR/FIRST_TIME sans don depuis 18 mois → INACTIVE ; PAUSED dont `deferredUntil` passé → état antérieur |
| `donor.reactivation` | hebdomadaire | INACTIVE → relance douce via moteur (EF-M9-07) |
| `doctor.trust-promotion` | quotidien | promotion T1→T2 sur historique sain (§5.8) |
| `doctor.reverify` | quotidien | `reverifyDueAt` atteint → notification, puis rétrogradation après 30 j de grâce (EF-M1-09) |

**Test type** : horloge simulée (`jest.useFakeTimers` + injection d'un `Clock`), vérifier idempotence (double exécution = même état).

### 5.8 Vérification médecin et niveaux de confiance (annexe A du Volet 1)

Implémente le dispositif anti-« faux médecin ». **Toute** capacité sensible (recherche, réservation) est conditionnée par `trustLevel` — appliqué par un guard dédié `TrustLevelGuard(min)` posé sur les routes de E3/E4, en plus du RolesGuard.

**Règles à implémenter (service `doctors-trust`)** :

```
canSearch(doctor)   : trustLevel >= 1 && !reservationSuspended
canReserve(doctor)  : canSearch && activeReservations(doctor) < cap.active(trustLevel)
                      && reservationsLast24h(doctor) < cap.daily(trustLevel)
autoConfirmEligible : trustLevel == 2 && dans les plafonds
promoteToT2(doctor) : trustLevel == 1 && withdrawnCount(6 mois) >= 5
                      && flags(doctor) == 0   → +VerificationEvidence(HISTORY_PROMOTION)
autoSuspend(doctor) : expiredRate(10 dernières réservations) > 0.5
                      || flags de 2 banques distinctes non résolus
                      → reservationSuspended = true + notif admin + audit
```

Plafonds par défaut (paramétrables via référentiel, EF-M4-10) : T1 = 3 actives / 5 par 24 h ; T2 = 6 actives / 10 par 24 h. Dépassement → 409 `RESERVATION_CAP_REACHED` avec message français explicite.

**Endpoints associés** : `POST /reservations/{id}/flag` (rôle banque, un par banque et par réservation) ; `GET /admin/doctors/{id}/verification` + `POST /admin/doctors/{id}/evidences` (checklist A.4 outillée — chaque coche crée une `VerificationEvidence` avec `verifiedBy`) ; `POST /admin/doctors/{id}/trust` (promotion/rétrogradation manuelle motivée).

**Classification de l'information (EF-M3-08)** : les quantités de stock ne sortent **que** par `POST /search/blood` (T1+) et par les routes banque/admin. Les routes publiques/donneur (`banks/nearby`, alertes de tension) n'exposent jamais de quantités — test d'inspection des DTO exigé.

**Tests exigés** : T0 bloqué sur recherche et réservation (403) ; plafonds atteints → 409 ; auto-confirmation refusée à un T1 même en urgence vitale ; suspension automatique au 6ᵉ échec sur 10 ; deux flags de banques distinctes → gel ; promotion T2 au 5ᵉ retrait honoré ; numéro d'ordre en doublon → les deux comptes gelés ; DTO publics sans aucune quantité de stock.

### 5.9 Éligibilité donneur — `domain/eligibility`

```ts
function nextEligibleDate(lastDonation: {date: Date, type: 'WHOLE_BLOOD'|'PLASMA'|'PLATELETS'},
                          sex: 'M'|'F', donationsLast12mo: number): Date;
```

Sang total : +8 semaines, plafond 4/an (F) et 6/an (M) — si plafond atteint, prochaine date = anniversaire du don le plus ancien de la fenêtre. Ajournement temporaire : `deferredUntil` **remplace** le calcul. Ces constantes vivent dans `ProductConfig`-like referential (`EligibilityConfig`), administrable. Tests table-driven incluant les bornes de plafond annuel.

---

## 6. Contrats API — inventaire par épic

Détail des routes (méthode, rôle, DTO) à générer dans Swagger ; inventaire de référence :

| Épic | Routes |
|---|---|
| E1 | `POST /auth/register/doctor` · `/auth/register/bank` · `/auth/register/donor` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `POST /auth/password-reset/request` · `/confirm` · `GET/PATCH /me` |
| E2 | `GET/POST /banks/{id}/stock` · `PATCH/DELETE /banks/{id}/stock/{lotId}` · `GET /banks/{id}/stock/movements` · `GET/PUT /banks/{id}/thresholds` · `GET /banks/{id}/dashboard` |
| E3 | `POST /search/blood` · `GET /banks/nearby` · `POST /search/watch` (alerte dispo EF-M3-05) |
| E4 | `POST /reservations` · `GET /reservations?mine` · `GET /reservations/{id}` · `POST /reservations/{id}/confirm|refuse|cancel|withdraw` · `POST /reservations/{id}/flag` · `POST /qr/verify` |
| E5 | `GET /notifications` · `POST /notifications/{id}/read` · `GET /audit?entity=&id=` (admin/manager) |
| E6 | `GET /admin/accounts/pending` · `POST /admin/accounts/{id}/approve|reject` · `GET /admin/doctors/{id}/verification` · `POST /admin/doctors/{id}/evidences` · `POST /admin/doctors/{id}/trust` · `GET /admin/stats` · `GET/PUT /admin/referentials` |
| E7 | `GET /donors/me` · `GET /donors/me/eligibility` · `PATCH /donors/me/consents` · `GET /donation-sites` · `POST/PATCH /appointments` · `POST /banks/{id}/donations` · `POST /banks/{id}/donors/light` (M15) |
| E8 | `GET /tension-alerts/active` · `POST /tension-alerts` · `POST /tension-alerts/{id}/respond` · `GET /content` · `GET /donors/me/badges` |
| E9 | `GET/POST /communities` · `POST /communities/{id}/join` · `GET /challenges/{id}` · `POST /referrals` · `GET /r/{code}` (public) · `GET /donors/me/impact` |

---

## 7. Frontend Flutter — structure et conventions

### 7.1 Arborescence (feature-first)

```
apps/mobile/lib/
├── main.dart                       # ProviderScope + bootstrap
├── app/
│   ├── router.dart                 # go_router : table complète + guards (§7.4)
│   ├── theme/                      # tokens (couleurs, typo, espacements), thèmes clair/sombre
│   └── l10n/                       # app_fr.arb — AUCUNE chaîne en dur dans les widgets
├── core/
│   ├── api/                        # Dio unique + intercepteurs (auth, retry, erreurs)
│   ├── storage/                    # flutter_secure_storage (jetons)
│   ├── errors/                     # AppException(code, messageFr) ← mapping enveloppe API
│   └── widgets/                    # boutons, champs, états vide/erreur/chargement partagés
├── features/
│   ├── auth/        {data/ domain/ presentation/}
│   ├── doctor_search/              # E3 : formulaire, résultats liste+carte
│   ├── reservations/               # E4 : création, suivi, QR
│   ├── bank_stock/                 # E2 : dashboard, lots, mouvements
│   ├── bank_withdraw/              # E4 : scan, vérification, retrait
│   ├── bank_donations/             # E7 : enregistrer un don
│   ├── donor_home/                 # E7 : éligibilité, RDV, carte
│   ├── donor_map/                  # E7 : flutter_map, repères, fiches
│   ├── donor_booklet/              # E7/E9 : carnet, badges, impact
│   ├── alerts/                     # E8 : alertes de tension
│   └── communities/                # E9
└── (chaque feature) :
    data/          # repository implémentant l'interface domain, DTO freezed
    domain/        # entités + interface repository (sans Flutter)
    presentation/  # écrans + providers Riverpod (AsyncNotifier) + widgets
```

### 7.2 Patterns imposés

- **Un `Provider` de repository par feature** (injecté, remplaçable par un mock en test) ; **un `AsyncNotifier` par écran** exposant un état immuable freezed `ScreenState`.
- Tout appel réseau passe par le Dio central. Intercepteurs : (1) injection du Bearer ; (2) sur 401 → tentative unique de refresh (mutex — une seule requête de refresh simultanée), rejouer la requête, sinon déconnexion propre ; (3) mapping enveloppe erreur → `AppException` ; (4) retry ×2 backoff sur erreurs réseau **idempotentes uniquement** (GET).
- États UI systématiques : chaque écran gère `loading / error(retry) / empty / data` — les widgets partagés de `core/widgets` sont obligatoires (cohérence + testabilité).
- Aucune logique métier dans les widgets ; le calcul d'affichage vit dans le notifier ou le domain.

### 7.3 Design system (tokens)

`app/theme/tokens.dart` : `primary #D91F26` (rouge sang, réservé aux actions principales et à l'identité), `secondary #1C3665` (bandeaux), sémantiques `success/warning/critical` distincts de l'accent, neutres légèrement teintés, échelle typographique (display 24 / title 20 / body 16 / caption 13), rayons et espacements sur grille de 4. Thèmes clair **et** sombre dès le départ (ENF-UX-04). Cibles tactiles ≥ 48 dp.

### 7.4 Table de routage (go_router)

```
/                         → redirection selon session + rôle
/onboarding               (première ouverture uniquement — flag en storage)
/login  /register/:role  /password-reset
--- ShellRoute DOCTOR ---     onglets: Recherche | Réservations | Profil
/doctor/search            /doctor/results        (liste ⇄ carte, même état)
/doctor/reserve           /doctor/reservations   /doctor/reservations/:id   (QR + statut live)
--- ShellRoute BANK ---       onglets: Tableau de bord | Réservations | Scanner | Dons
/bank/dashboard           /bank/stock  /bank/stock/new  /bank/stock/:lotId
/bank/reservations        /bank/scan   /bank/withdraw/:reservationId
/bank/donations/new       /bank/campaigns
--- ShellRoute DONOR ---      onglets: Accueil | Carte | Carnet | Communautés
/donor/home               /donor/map   /donor/sites/:id
/donor/appointments/new   /donor/booklet  /donor/communities  /donor/alerts/:id
--- redirect guard: non authentifié → /login ; rôle ≠ shell → shell du rôle ;
    compte PENDING_VALIDATION → écran d'attente dédié
```

### 7.5 Écrans critiques — exigences d'implémentation

- **Résultats de recherche (E3)** : un seul provider d'état partagé entre vue liste et vue carte (bascule sans re-fetch) ; repères de carte colorés par disponibilité ; tap sur repère → carte de détail bas d'écran → CTA « Réserver ici ».
- **QR médecin (E4)** : l'écran affiche QR + code court + statut de la réservation **rafraîchi** (polling 30 s ou au retour au premier plan) ; états expiré/retiré rendus visuellement.
- **Scan banque (E4)** : `mobile_scanner` → appel `qr/verify` → écran de verdict à fort contraste (VALIDE vert / motif de rejet rouge, en français) → bouton unique « Confirmer le retrait ».
- **Accueil donneur (E7)** : premier bloc = éligibilité (« Vous pouvez donner » / compte à rebours), bouton unique « Prendre rendez-vous » ; parcours alerte → RDV en **≤ 3 gestes** (exigence testée, §9.2).
- **Permissions** : géolocalisation et caméra demandées **en contexte** (au moment de l'usage), avec écran d'explication préalable et repli fonctionnel (liste triée par commune si géoloc refusée).

### 7.6 Console admin (React)

Vite + TS strict + TanStack Query + Tailwind. Pages : Connexion (rôle ADMIN uniquement) · File de validation (liste + détail justificatif + approuver/rejeter avec motif) · Banques et comptes · Statistiques (cartes de synthèse + entonnoir donneur E8+) · Référentiels · Contenus (E8). Client API généré depuis l'OpenAPI (`openapi-typescript`) — pas de types dupliqués à la main.

---

## 8. Stratégie de tests

### 8.1 Backend

| Niveau | Outil | Périmètre | Seuil |
|---|---|---|---|
| Unitaire | Jest | tout `domain/` (compatibilité, FSM, éligibilité, moteur de sollicitation) — fonctions pures, table-driven | **≥ 90 %** sur `domain/` |
| Intégration | Jest + Supertest + Testcontainers (PostgreSQL+PostGIS, Redis réels) | chaque module : routes, RBAC/Ownership, validation, transactions (allocation FEFO concurrente), jobs | ≥ 80 % global backend |
| E2E | Jest, environnement docker-compose | **le scénario de recette du CdC §15** automatisé : inscription médecin → validation admin → stock banque → recherche géo → réservation → confirmation → verify → withdraw → assertions d'audit ; + scénarios d'échec (QR rejoué, expiration qui libère le stock, compte non validé bloqué) | passe en CI sur `develop` |

Conventions : fixtures par factory (`test/factories/`), aucune dépendance à l'ordre des tests, horloge injectable partout où le temps intervient.

### 8.2 Mobile

| Niveau | Outil | Périmètre |
|---|---|---|
| Unitaire | flutter_test + mocktail | notifiers (états loading/error/data), mappers DTO, redirections du router |
| Widget | flutter_test | parcours critiques avec repository mocké : connexion (validation + erreurs API), recherche → résultats → réservation, scan → verdict → retrait, alerte → RDV **en comptant les taps (≤ 3)** |
| Intégration | integration_test | lancement app + navigation par rôle sur backend local seedé (smoke test, exécuté en CI nightly) |

### 8.3 Admin

Vitest + React Testing Library sur la file de validation (approve/reject) ; typage garanti par le client OpenAPI généré.

---

## 9. Sécurité — checklist d'implémentation (bloquante)

- [ ] Argon2id (memoryCost 19 MiB, timeCost 2, parallelism 1 minimum) — jamais de hash maison.
- [ ] Access 15 min ; refresh 30 j, opaque, hashé (sha256) en base, **rotation à chaque usage**, révocation en cascade si réutilisation détectée.
- [ ] `helmet`, CORS liste blanche, désactivation de `x-powered-by`.
- [ ] Aucune donnée sensible dans les logs (filtre de rédaction : password, token, authorization).
- [ ] Mobile : jetons uniquement dans `flutter_secure_storage` ; aucune donnée patient en cache disque ; pas de log en release (`kReleaseMode`).
- [ ] Fichiers justificatifs : bucket privé, URLs signées à durée courte, types MIME contrôlés.
- [ ] Audit `ACCESS_DENIED` sur toute violation d'Ownership.
- [ ] `npm audit` / `dart pub outdated` en CI ; échec sur vulnérabilité critique.

---

## 10. CI/CD (GitHub Actions)

- `ci-api.yml` — PR + develop : lint (eslint), typecheck, unit, intégration (services postgres/redis), e2e (develop uniquement), couverture avec seuils bloquants.
- `ci-mobile.yml` — `dart format --set-exit-if-changed`, `flutter analyze` (zéro warning), `flutter test --coverage`, build APK debug (artefact de PR).
- `ci-admin.yml` — lint, typecheck, vitest, build.
- `deploy.yml` — push sur `main` : migrations Prisma puis déploiement API staging + admin ; production sur tag `v*` avec approbation manuelle. Build AAB signé sur tag (secrets de signature en GitHub Secrets).

## 11. Configuration (variables d'environnement API)

`DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL=15m`, `REFRESH_TTL_DAYS=30`, `QR_JWS_PRIVATE_KEY`, `QR_JWS_PUBLIC_KEY`, `FCM_SERVICE_ACCOUNT_JSON`, `SMS_PROVIDER=mock|real`, `SMS_API_KEY`, `OBJECT_STORAGE_*`, `APP_TZ=Africa/Porto-Novo`, `RESERVATION_PENDING_TTL_HOURS=2`. Validées au démarrage par un schéma zod — l'API refuse de démarrer si incomplet. Mobile : `--dart-define=API_BASE_URL=…` par flavor (dev/staging/prod).

**Seed (`prisma/seed.ts`)** : 1 admin, 2 banques ACTIVE géolocalisées à Cotonou + agents, 1 gestionnaire, 2 médecins ACTIVE + 1 PENDING, 5 donneurs (états variés), `ProductConfig` (CGR 42 j, PFC 365 j, CP 5 j, ST 35 j), stock varié dont un lot périmant sous 24 h et un groupe sous seuil, 1 campagne, 3 contenus. Le seed rend **toutes les démos et tests e2e reproductibles**.

---

## 12. Plan d'exécution — épics et tâches

> Charges en jours-dev indicatives. Dépendances strictes. Chaque tâche inclut ses tests (§8) dans sa DoD.

### E0 — Bootstrap (3 j) — dépend de : rien
| ID | Tâche |
|---|---|
| T-001 | Monorepo, docker-compose (postgres+postgis, redis, mailpit), README de démarrage |
| T-002 | Squelette NestJS : config zod, Prisma, enveloppe d'erreur globale, `/healthz`, Swagger, throttler |
| T-003 | Squelette Flutter : thème/tokens clair+sombre, l10n fr, Dio + intercepteurs, go_router minimal, écrans placeholder |
| T-004 | Squelette admin React + client OpenAPI généré ; les 3 workflows CI verts |

### E1 — Auth & comptes (8 j) — dépend de : E0
| ID | Tâche |
|---|---|
| T-101 | Migration User/profils/RefreshToken ; register des 3 rôles (statut PENDING pour pro) + upload justificatif |
| T-102 | Login, refresh rotatif avec détection de réutilisation, logout, reset mot de passe ; RolesGuard + OwnershipGuard + décorateurs |
| T-103 | Mobile : écrans login/register/reset, persistance session (EF-M1-06), écran « compte en attente », redirections par rôle |
| T-104 | Tests : intégration auth complète (dont rotation et réutilisation de refresh), widget tests login/register |
| T-105 | Niveaux de confiance médecin : `trustLevel`, `VerificationEvidence`, `TrustLevelGuard`, gel automatique sur doublon de numéro d'ordre (§5.8) — tests T0 bloqué / DTO sans stock |

### E2 — Stock (7 j) — dépend de : E1
T-201 migration stock + `ProductConfig` + calcul péremption ; T-202 CRUD lots + mouvements avec motifs + stock disponible (§5.2) ; T-203 seuils + job `lot.expire` + `threshold-check` (notification in-app simple à ce stade) ; T-204 mobile banque : dashboard (EF-M2-03), saisie de lot < 30 s, liste/modification ; T-205 tests intégration (dont calcul disponible et exclusion des périmés) + widget tests saisie.

### E3 — Recherche + carte (7 j) — dépend de : E2
T-301 `domain/compatibility` complet + tests matrice ; T-302 migration PostGIS + `search/blood` + `banks/nearby` (tests intégration avec géodonnées seedées) ; T-303 mobile : formulaire de recherche, résultats **liste ⇄ carte** (flutter_map, provider partagé), fiche banque, itinéraire, gestion permission géoloc avec repli ; T-304 `search/watch` (EF-M3-05).

### E4 — Réservation + QR (10 j) — dépend de : E3
T-401 `domain/reservation-fsm` pur + tests exhaustifs ; T-402 endpoints + allocation FEFO transactionnelle + test de concurrence ; T-403 module `qr` (JWS, verify, code court) + job `reservation.expire` ; T-404 mobile médecin : formulaire patient → récap → suivi temps réel → écran QR ; T-405 mobile banque : file des réservations (confirmer/refuser), scan → verdict → retrait, bouton « Signaler une anomalie » ; T-406 plafonds de réservation + suspension automatique + signalements + jobs de promotion/re-vérification (§5.8) avec leurs tests ; T-407 **e2e scénario de recette complet** (§8.1), incluant les cas « faux médecin » (T0 bloqué, plafond atteint, gel sur signalements) — jalon : fin du MVP distribution.

### E5 — Audit & notifications (5 j) — dépend de : E4
T-501 intercepteur d'audit systématique + endpoints de consultation ; T-502 NotificationService multi-canal (FCM réel, SMS mock, in-app) branché sur tous les événements des épics précédents ; T-503 mobile : centre de notifications + deep links (notification → écran concerné).

### E6 — Console admin (5 j) — dépend de : E5
T-601 endpoints admin (file de validation, vérification médecin, stats, référentiels) ; T-602 React : validation avec visualisation des justificatifs et **checklist de vérification outillée** (annexe A.4 du Volet 1 — concordance des pièces, tableau de l'ordre, contre-appel hôpital ; chaque coche journalisée avec l'identité du vérificateur), gestion des signalements et des niveaux de confiance, stats, référentiels ; T-603 tests.

### E7 — Socle donneur / Lot D1 (8 j) — dépend de : E5 (parallélisable avec E6)
T-701 migrations donneur + `domain/eligibility` + tests ; T-702 enregistrement des dons côté banque (scan carte donneur / téléphone, issue, invitation SMS compensation EF-M14-01, canal d'acquisition EF-M14-04) ; T-703 rendez-vous + rappels J-2/J0 ; T-704 mobile donneur : accueil éligibilité, **carte des lieux (EF-M7-04/04b)**, RDV ≤ 3 gestes (widget test comptant les taps), carte de donneur QR ; T-705 mobile banque : écran « Enregistrer un don » ≤ 5 s + profil léger SMS (M15).

### E8 — Mobilisation / Lot D2 (8 j) — dépend de : E7
T-801 **moteur de sollicitation** (§5.6) + tests quotas/consentements/silence ; T-802 alertes de tension : déclenchement auto (job seuils), ciblage géo+groupe+éligibilité, objectif collectif, clôture avec remerciement ; T-803 badges/jalons (ENF-ETH-02 : badge de démarche même si ajourné) + contenus éducatifs administrables ; T-804 mobile : écran alerte → RDV, carnet enrichi, contenus ; T-805 parcours ajourné temporaire (EF-M7-10) + relance de réactivation.

### E9 — Amplification / Lot D3 (10 j) — dépend de : E8
T-901 boucle d'impact : rattachement don→lot dans le flux de saisie, ImpactEvents sur qualification et retrait, notification différée anonymisée + message générique garanti (EF-M11-03) ; T-902 communautés, défis d'équipes (comptage banque uniquement), ambassadeurs ; T-903 parrainage (codes signés, page publique `/r/{code}`) + appels vérifiés partageables (EF-M9-05, expiration + page de vérification) ; T-904 passerelle SMS réelle + STOP (M15) ; T-905 entonnoir donneur dans l'admin (KPI O7–O13).

**Récapitulatif** : E0→E6 ≈ 45 j-dev (MVP complet distribution + admin), E7 ≈ 8 j (dans le MVP conformément au lot D1), E8+E9 ≈ 18 j. Cohérent avec le phasage P2/P4/P5 des cahiers des charges pour une équipe de 2 développeurs.

---

## 13. Critères de sortie globaux

1. Scénario e2e de recette (T-407) vert en CI, y compris les cas d'échec (QR falsifié/rejoué, expiration libérant le stock, compte non validé bloqué, plafond de réservation atteint, gel sur signalements, transition FSM invalide → 409).
2. Seuils de couverture atteints (≥ 90 % `domain/`, ≥ 80 % backend global) ; `flutter analyze` et lints à zéro.
3. Checklist sécurité §9 intégralement cochée ; revue croisée de `docs/DECISIONS.md`.
4. Parcours chronométrés conformes : réservation ≤ 4 écrans, alerte → RDV ≤ 3 gestes, enregistrement d'un don ≤ 5 s (vérifiés par tests widget + session manuelle sur build staging).
5. Swagger à jour et publié ; seed reproductible ; démo complète exécutable depuis un poste vierge avec le README.
