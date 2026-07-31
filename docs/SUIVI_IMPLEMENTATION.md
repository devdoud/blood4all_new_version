
# Suivi d'implémentation — Blood4All V2

> Document de pilotage. Chaque lot correspond aux épics du `PLAN_IMPLEMENTATION.md` (références T-xxx).
> Statuts : ⬜ à faire · 🟨 en cours · ✅ terminé (DoD validée : code + tests verts + lint OK).
> Règle : on ne démarre pas un lot tant que ses dépendances ne sont pas ✅.

**Décision de structure** (voir `DECISIONS.md`) : le backend vit dans `backend/` (et non `apps/api`), le mobile dans `mobile/`, la console admin dans `admin/`.

---

## Backend (`backend/`)

### Lot B0 — Bootstrap backend — ✅ terminé (2026-07-09)
Réf. plan : T-001, T-002 · Dépend de : rien

- [x] `docker-compose.yml` : PostgreSQL+PostGIS, Redis, Mailpit
- [x] Squelette NestJS : structure §3.1 du plan, TypeScript strict
- [x] Config typée validée par zod au démarrage (§11 du plan) — démarrage refusé si invalide
- [x] Enveloppe d'erreur globale `{ error: { code, message, details } }` + filtre (codes stables dans `error-codes.ts`)
- [x] Versioning `/api/v1`, helmet, CORS, ValidationPipe globale (whitelist)
- [x] Throttler (rate limiting) configuré — 100 req/min par défaut, limites fines en B1/B3
- [x] Prisma initialisé : datasource + generator + modèles du socle comptes (migration exécutée en B1)
- [x] `GET /healthz` (liveness, sans dépendance BDD) + `GET /readyz` (ping BDD, 503 si injoignable)
- [x] Swagger sur `/api/docs` (hors production)
- [x] Jest opérationnel : 11 tests unitaires + 2 tests e2e verts
- [x] Lint (eslint typescript strict + prettier) sans erreur
- [x] README backend : démarrage local documenté

**Vérifié** : build OK · lint 0 erreur · 13 tests verts · démarrage réel confirmé (`/healthz` 200, `/readyz` 503 en enveloppe sans BDD, 404 en enveloppe).

### Lot B1 — Auth & comptes — ✅ terminé (2026-07-09)
Réf. plan : T-101, T-102, T-105 · Dépend de : B0

- [x] Migration `b1_accounts` : User, RefreshToken, PasswordResetToken, DoctorProfile, BloodBank, BankStaff, DonorProfile, VerificationEvidence
- [x] Register 3 rôles (médecin/banque → `PENDING_VALIDATION` ; donneur actif immédiatement) ; justificatif accepté en référence (module de stockage fichiers : voir DECISIONS)
- [x] Login Argon2id (19 MiB/t2 — OWASP), access JWT 15 min, refresh opaque rotatif hashé + **détection de réutilisation → révocation de toutes les sessions**
- [x] Logout (révocation du jeton présenté), reset mot de passe par code 6 chiffres (request/confirm, sans énumération de comptes, révoque toutes les sessions)
- [x] Guards globaux `JwtAuthGuard` (rechargement utilisateur à chaque requête) + `RolesGuard` ; `TrustLevelGuard` et `BankOwnershipGuard` prêts pour B2/B3 ; décorateurs `@Public`/`@Roles`/`@MinTrustLevel`/`@CurrentUser`
- [x] Niveaux de confiance : `trustLevel` T0 à l'inscription ; **gel automatique du compte existant sur doublon de numéro d'ordre** + trace `VerificationEvidence`
- [x] `GET/PATCH /me` — DTO de sortie en liste blanche (test d'inspection : jamais de `passwordHash`)
- [x] Tests : 21 unitaires + 16 intégration sur PostgreSQL réel (flux complet, rotation, réutilisation détectée, verrouillage, doublon gelé, reset)
- [x] Verrouillage 15 min après 5 échecs + throttling auth 5 req/min/IP

**Vérifié** : build OK · lint 0 erreur · 37 tests verts (dont 16 d'intégration sur base réelle).

### Lot B2 — Stock — ✅ terminé (2026-07-09)
Réf. plan : T-201, T-202, T-203 · Dépend de : B1

- [x] Migration `b2_stock` : ProductConfig, StockLot, StockMovement, StockThreshold — **référentiel produits inséré dans la migration** (CGR 42 j, PFC 365 j, CP 5 j, ST 35 j) donc présent dans tous les environnements
- [x] CRUD lots : péremption auto-calculée depuis le référentiel (modifiable), sorties LOCAL_USE/TRANSFER/DESTRUCTION/ADJUSTMENT avec **motif obligatoire**, DEPLETED à 0, DELETE = WITHDRAWN + mouvement DESTRUCTION, liste triée FEFO
- [x] Stock disponible en **requête agrégée unique** (`groupBy` + somme) excluant périmés — la soustraction des réservations se branche au lot B4 (point d'extension documenté)
- [x] Dashboard banque : grille dispo par produit×groupe, lots périmant < 7 j, sous-seuils
- [x] Jobs `lot.expire` (statut EXPIRED + mouvement EXPIRY) et `stock.threshold-check` (sur événement à chaque mutation + balayage horaire) — logique en services à horloge injectable, cron via @nestjs/schedule
- [x] Guards en action : `BankOwnershipGuard` (403 inter-banques), `ActiveStatusGuard` (banque PENDING bloquée), seuils réservés au gestionnaire
- [x] Tests : 17 tests d'intégration (péremption +42 j vérifiée, motif obligatoire, sur-décrément 409, mouvements journalisés, dashboard agrégé, **jobs idempotents à horloge simulée**, dispo excluant les périmés)

**Vérifié** : build OK · lint 0 erreur · 54 tests verts (21 unitaires + 33 intégration).

### Lot B3 — Recherche & géolocalisation — ✅ terminé (2026-07-09)
Réf. plan : T-301, T-302, T-304 · Dépend de : B2

- [x] `domain/compatibility` pur (zéro dépendance) : matrice CGR/ST complète, **PFC inversée** (AB donneur universel de plasma), CP iso-groupe + repli plasma marqué `secondary` — 19 tests table-driven couvrant les 8 receveurs, propriétés invariantes (O− partout, iso toujours premier, pas de doublon) et contre-exemples
- [x] Migration `b3_geo_search` : extension PostGIS, colonne `geog` **générée** depuis lat/lng + index GIST, table SearchWatch — appliquée aux deux bases
- [x] `POST /search/blood` : compatibles selon le produit, banques ACTIVE dans le rayon (ST_DWithin), stock agrégé en SQL, tri par distance (ST_Distance), lots périmant < 24 h exclus (§6.4), flag `isoGroup` par groupe — protégé `@Roles(DOCTOR)` + `@MinTrustLevel(1)` + throttle 30/min
- [x] `GET /banks/nearby` pour la carte : distances triées, horaires — **test d'inspection : aucune quantité ni groupe sanguin dans le DTO public** (EF-M3-08)
- [x] `POST /search/watch` : veille 24 h persistée (T1+ uniquement) — déclenchement notifié au lot B5
- [x] Tests : 11 tests d'intégration géo (Cotonou ↔ Porto-Novo réels, rayon 10 vs 50 km, banque PENDING invisible, règle plasma inversée vérifiée en base, **T0 actif-mais-rétrogradé bloqué INSUFFICIENT_TRUST**, donneur/banque 403)

**Vérifié** : build OK · lint 0 erreur · 84 tests verts (40 unitaires + 44 intégration).

### Lot B4 — Réservations & QR — ✅ terminé (2026-07-13)
Réf. plan : T-401, T-402, T-403, T-406, T-407 · Dépend de : B3

- [x] `domain/reservation-fsm` pur : table de transitions §5.4 — tests exhaustifs (7 transitions valides + rejet de toutes les autres combinaisons états×actions, états terminaux figés)
- [x] Endpoints réservation complets (create/confirm/refuse/cancel/withdraw/flag/list/detail) + allocation **FEFO transactionnelle sérialisable** avec retry P2034 et `FOR UPDATE` — vérifiée en test (2 lots, le plus proche de la péremption alloué d'abord)
- [x] Plafonds par niveau (T1 : 3 actives / 5 par 24 h ; T2 : 6/10) → 409 `RESERVATION_CAP_REACHED` ; **suspension auto** sur taux d'expiration > 50 % et sur signalements de 2 banques distinctes ; auto-confirmation UVI réservée aux T2 (T1 reste PENDING — testé)
- [x] Module QR : **JWS ES256** au payload minimal (jti+rid — test d'inspection du payload), clés éphémères hors prod / obligatoires en prod, `POST /qr/verify` avec verdicts explicites (VALID/ALREADY_USED/EXPIRED/CANCELLED/INVALID_SIGNATURE/NOT_FOUND), code court Crockford 8 caractères, **anti-rejeu atomique** (2 retraits concurrents → un seul passe, testé)
- [x] Jobs : `reservation.expire` (chaque minute, idempotent, libère le stock, déclenche le contrôle de taux), `doctor.trust-promotion` (T2 après 5 retraits honorés + preuve HISTORY_PROMOTION, testé), `doctor.reverify` (rétrogradation après grâce)
- [x] Recherche et dashboard branchés sur le stock **disponible = physique − réservé** (CTE SQL) — l'immobilisation est visible dès la création, la libération dès annulation/refus/expiration (testé chiffres exacts)
- [x] **Scénario de recette complet en e2e** (CdC §15) : recherche → réservation → confirmation banque (TTL 12 h) → QR remis au médecin seul → verify (autre banque 403, bonne banque VALID+détails) → retrait (stock décrémenté, mouvement tracé, chronologie PENDING→CONFIRMED→WITHDRAWN) → anti-rejeu ; + tous les cas d'échec (JWS falsifié, code inconnu, plafonds, suspension, gel, transitions invalides, propriété croisée médecin/banque)
- [x] 🏁 **Jalon : MVP distribution backend terminé**

**Vérifié** : build OK · lint 0 erreur · **115 tests verts** (50 unitaires + 65 intégration, dont 19 pour la recette B4).

### Lot B5 — Audit & notifications — ✅ terminé (2026-07-15)
Réf. plan : T-501, T-502 · Dépend de : B4

- [x] `AuditLog` **append-only garanti en base** (trigger SQL bloquant UPDATE/DELETE — testé) + rédaction systématique des secrets (`redact`, testé : aucun hash/mot de passe dans l'audit)
- [x] **Intercepteur d'audit global** : toute mutation HTTP journalisée (auteur, route, IP, corps rédigé) ; routes auth tracées **sans corps** ; tout 403 produit une entrée `ACCESS_DENIED` via le filtre global
- [x] Audit métier des jobs (acteur système) : `RESERVATION_EXPIRED` journalisé
- [x] `GET /audit` : admin en requête libre ; **gestionnaire limité à une entité de sa banque** (vérification de propriété) ; médecin refusé
- [x] **NotificationService multi-canal** : in-app toujours persisté, abstractions `PushChannel`/`SmsChannel` (FCM branché au lot M5 — les jetons d'appareil viennent du mobile ; SMS mock, repli sur types critiques EF-M6-02), **déduplication 24 h** anti-spam des alertes de seuil
- [x] Branché sur tous les événements B1–B4 : demande→banque, confirmation→médecin (critique), refus avec motif, annulation→banque, retrait→médecin, expiration→les deux, lot périmé→banque, sous-seuil→gestionnaire
- [x] Centre de notifications (EF-M6-03) : liste paginée + compteur non-lues, marquage lu/tout-lu, isolation par utilisateur (404 sur autrui)
- [x] Tests : 9 tests d'intégration (cycle complet notifié, dédup vérifiée, audit auteur/système, ACCESS_DENIED, périmètre gestionnaire, append-only) + 2 unitaires `redact`

**Vérifié** : build OK · lint 0 erreur · **126 tests verts** (52 unitaires + 74 intégration).

### Lot B6 — Endpoints admin — ✅ terminé (2026-07-16)
Réf. plan : T-601 · Dépend de : B5

- [x] **File de validation** (EF-M8-01) : comptes PENDING triés par ancienneté (SLA 48 h), justificatifs exposés, **coches manquantes calculées** par dossier
- [x] **Checklist A.4 outillée et bloquante** : chaque coche = `VerificationEvidence` signée (`verifiedBy`, `verifiedAt`) ; l'approbation d'un médecin est **refusée (409) tant que les 3 coches obligatoires manquent** (concordance des pièces, tableau ONMB, contre-appel hôpital) ; approbation = ACTIVE + T1 + re-vérification à 365 j + notification — testé jusqu'à l'accès recherche effectif
- [x] Rejet motivé (compte + banque REJECTED, connexion bloquée, motif notifié) ; double traitement refusé
- [x] **Gestion de confiance** : `POST /admin/doctors/{id}/trust` — changement de niveau motivé tracé en `MANUAL_TRUST_CHANGE`, pose/levée de suspension
- [x] **Signalements** : file admin avec contexte médecin, instruction avec note, double instruction refusée, consultation des instruits
- [x] **Stats** (EF-M8-02) : comptes par rôle/statut, réservations 30 j, stock national par groupe, banques actives, dossiers en attente, signalements ouverts
- [x] **Référentiels administrables** (EF-M8-04) : durées de vie des produits — testé jusqu'à l'effet réel (CP passé à 7 j → péremption des nouveaux lots à +7 j)
- [x] RBAC : toutes les routes `@Roles(ADMIN)` — donneur/médecin/gestionnaire refoulés (testé)

**Vérifié** : build OK · lint 0 erreur · **140 tests verts** (52 unitaires + 88 intégration, dont 14 pour la console admin).

### Lot B7 — Donneurs (socle, D1) — ✅ terminé (2026-07-22)
Réf. plan : T-701, T-702, T-703 · Dépend de : B5

- [x] Migration `b7_donors` : Donation, Appointment, EligibilityConfig, SolicitationLog (schéma prêt pour B8), extension DonorProfile (phone, sex, state, nextEligibleAt, deferredUntil, acquisition) — référentiel d'éligibilité seedé (WHOLE_BLOOD 56j/4F/6M conforme au CdC §8.1 ; PLASMA/PLATELETS intervalles exacts, plafonds provisoires documentés)
- [x] `domain/eligibility` pur : `nextEligibleDate` avec délai + plafond annuel glissant (report à l'anniversaire du don le plus ancien de la fenêtre), `effectiveEligibleAt` (l'ajournement remplace le calcul), `canDonateNow` — 24 tests dont les bornes de plafond exactes
- [x] `domain/donor-lifecycle` pur : machine à états REGISTERED→FIRST_TIME→REGULAR→INACTIVE, PAUSED réversible, **PERM_DEFERRED terminal** (jamais recalculé) — 10 tests
- [x] Enregistrement des dons côté banque (EF-M7-06) : scan carte (`donorProfileId`) ou téléphone, issue COLLECTED/DEFERRED_TEMP/DEFERRED_PERM avec validations croisées, groupe confirmé, rattachement à un rendez-vous (→ HONORED)
- [x] **Verrou ENF-ETH-03** : `AppointmentsService` refuse tout rendez-vous antérieur à la date d'éligibilité effective (409 + date communiquée) et bloque tout profil PERM_DEFERRED — testé
- [x] Profil donneur léger SMS (M15, EF-M15-01) : création sans compte applicatif, doublon de téléphone refusé
- [x] **Conversion du don de compensation (EF-M14-01/04)** : invitation SMS automatique si donneur sans compte, canal d'acquisition basculé en `REPLACEMENT_CONVERT` — testé avec capture du canal SMS
- [x] Rendez-vous : création/reprogrammation/annulation avec ownership, jobs `eligibility-reminder` (dédup 1/cycle), `lifecycle-sweep` (recalcul depuis l'historique réel, pas d'état figé), rappels J-2/J0 + bascule MISSED
- [x] Tests : **22 tests d'intégration** (cycle de vie complet, plafonds, ajournements temporaire/définitif, profil léger, conversion compensation, jobs à horloge simulée)

**Vérifié** : build OK · lint 0 erreur · **186 tests verts** au total (76 unitaires + 110 intégration), aucune régression sur les lots B0–B6.

### Lot B8 — Mobilisation (D2) — ✅ terminé (2026-07-23)
Réf. plan : T-801, T-802, T-803, T-805 · Dépend de : B7

- [x] `domain/solicitation` pur : heures de silence 21h–7h Africa/Porto-Novo (UTC+1 fixe, sans heure d'été — décalage exact, pas de dépendance de fuseaux), report au 7h le jour même ou le lendemain — 12 tests aux bornes
- [x] **Moteur de sollicitation central** (`SolicitationService.solicit`) : PERM_DEFERRED jamais sollicité, consentement `consentAlerts` requis, quotas (2/30j tension_alert, 1/90j reactivation) sur `SolicitationLog`, envoi différé aux heures de silence via `PendingSolicitation` + job de purge idempotent (15 min) — pas de BullMQ pour ce MVP mono-instance (voir DECISIONS.md)
- [x] Alertes de tension (EF-M9-01→06) : déclenchement auto branché sur `ThresholdCheckService` du lot B2 (job périodique 15 min, découplé pour éviter un cycle de modules), déclenchement manuel banque/admin avec vérification de propriété, ciblage exact groupe+rayon (PostGIS)+consentement, priorité éligibles-maintenant vs éligibles-bientôt (≤30j), **arbitrage** anti-duplication (ni entre alertes concurrentes, ni au rappel périodique de la même alerte — bug réel détecté et corrigé pendant les tests), objectif collectif incrémenté aux dons COLLECTED rattachés, clôture par résolution du stock (pas du simple comptage) + remerciement collectif hors moteur (transactionnel)
- [x] Badges (EF-M10-01) : jalons sur **toute visite** (COLLECTED ou ajournée) — implémente ENF-ETH-02 sans badge « démarche » séparé — MILESTONE_1/3/5/10 seedés en migration
- [x] Contenus éducatifs (EF-M13-01/04) : `GET /content` public authentifié, `POST/PATCH /content` admin, brouillon invisible tant que non publié
- [x] Relance de réactivation hebdomadaire (`donor.reactivation`) via le même moteur central (quota 1/90j)
- [x] Tests : 18 tests d'intégration (ciblage différencié, silence, quota, dispatch idempotent, arbitrage inter-alertes et intra-alerte, réponse+progression+clôture+expiration, déclenchement auto, badges sur ajournement, réactivation, contenus)

**Vérifié** : build OK · lint 0 erreur · **88 tests unitaires + 128 tests d'intégration** (216 tests au total), aucune régression sur B0–B7.

### Lot B9 — Amplification (D3) — ⬜
Réf. plan : T-901, T-902, T-903, T-904, T-905 · Dépend de : B8

- [ ] Boucle d'impact : ImpactEvents (qualification, retrait), notification anonymisée différée + message générique garanti
- [ ] Communautés, défis d'équipes (comptage banque uniquement), ambassadeurs
- [ ] Parrainage (codes signés, page publique `/r/{code}`) + appels vérifiés partageables avec expiration
- [ ] Passerelle SMS réelle + STOP ; entonnoir donneur dans les stats admin (KPI O7–O13)

---

## Mobile (`mobile/`) — après B4 (l'API du MVP doit exister)

| Lot | Contenu | Réf. plan | Dépend de | Statut |
|---|---|---|---|---|
| M0 | Bootstrap Flutter : thème/tokens clair+sombre, l10n fr, Dio+intercepteurs, go_router, flavors | T-003 | B0 | ✅ |
| M1 | Auth : login/register/reset, session persistante, écran « en attente », redirections par rôle | T-103 | B1, M0 | ⬜ |
| M2 | Banque : dashboard stock, saisie lot < 30 s, mouvements | T-204 | B2, M1 | ⬜ |
| M3 | Médecin : recherche, résultats liste ⇄ carte (flutter_map), fiche banque, itinéraire | T-303 | B3, M1 | ⬜ |
| M4 | Réservation : formulaire patient → récap → suivi → QR ; banque : file, scan → verdict → retrait, signalement | T-404, T-405 | B4, M3 | ⬜ |
| M5 | Notifications push + centre + deep links | T-503 | B5, M4 | ⬜ |
| M6 | Donneur : accueil éligibilité, carte des lieux, RDV ≤ 3 gestes (test compteur de taps), carte donneur QR ; banque : enregistrer un don ≤ 5 s | T-704, T-705 | B7, M5 | ⬜ |
| M7 | Alertes de tension, carnet enrichi, contenus, communautés, impact | T-804 + E9 | B8/B9, M6 | ⬜ |

### Lot M0 — Bootstrap Flutter — ✅ terminé (2026-07-31)
Réf. plan : T-003 · Dépend de : B0

- [x] Projet Flutter créé dans `mobile/` (remplace l'ancien squelette V1 vide) — org `com.blood4all`, plateformes Android + iOS
- [x] Dépendances : `flutter_riverpod`/`riverpod_annotation`/`riverpod_generator` (état + DI), `go_router` (navigation), `dio` (réseau), `freezed`/`json_serializable` (modèles immuables), `flutter_secure_storage` (jetons), `flutter_localizations`/`intl` (l10n) — `intl` épinglé à `^0.20.2` pour matcher la contrainte SDK de `flutter_localizations` (voir DECISIONS.md)
- [x] Structure `app/{l10n,theme,router}` + `core/{api,storage,errors,widgets}` (plan §7.1)
- [x] Design tokens (plan §7.3) : `AppColors` (rouge marque réservé au primary/CTA, bleu nuit secondaire, neutres à teinte froide), `AppSemanticColors` en `ThemeExtension` (succès/attention/critique **structurellement distincts** du rouge de marque), grille d'espacement 4px + cible tactile 48dp, échelle typographique display24/title20/body16/caption13, thèmes clair **et** sombre dès le départ (ENF-UX-04)
- [x] Client réseau (plan §7.2) : `ApiClient` unique enveloppant Dio — injection du jeton, rafraîchissement sur 401 avec **mutex** (un seul refresh en vol, les requêtes concurrentes attendent le même `Future`, évite la double rotation du refresh token), ré-essai ×2 sur GET en cas d'incident réseau transitoire (jamais sur écriture), mapping systématique `DioException` → `AppException` (message backend passthrough si présent, sinon code résolu en français via l10n à l'affichage)
- [x] Stockage sécurisé des jetons (`flutter_secure_storage`, jamais `SharedPreferences`)
- [x] Widgets partagés `core/widgets` (chargement, erreur avec reprise, vide) branchés sur `AppException` + l10n — aucune chaîne en dur
- [x] l10n français (`app_fr.arb`, 8 clés), squelette go_router (route de démarrage — routes d'auth/rôles ajoutées en M1), écran de démarrage (`SplashScreen`)
- [x] Tests : 2 tests widget (rendu de l'écran de démarrage, délégués de localisation enregistrés)

**Vérifié** : `flutter analyze` 0 souci · **2 tests widget verts** · build Gradle (`assembleDebug`) OK · app installée et lancée sur émulateur Android (API 37), capture d'écran de l'écran de démarrage confirmée conforme au thème (fond bleu nuit, icône blanche, titre/slogan français, indicateur de chargement).

## Console admin (`admin/`) — après B6

| Lot | Contenu | Réf. plan | Dépend de | Statut |
|---|---|---|---|---|
| A0 | Bootstrap React+Vite+TS, client OpenAPI généré | T-004 | B0 | ⬜ |
| A1 | Validation des comptes : checklist A.4, justificatifs, trust, signalements | T-602 | B6, A0 | ⬜ |
| A2 | Stats, référentiels, contenus, entonnoir donneur | T-602, T-905 | B6/B9, A1 | ⬜ |

## Transverse

| Lot | Contenu | Dépend de | Statut |
|---|---|---|---|
| X0 | CI GitHub Actions : ci-backend, ci-mobile, ci-admin (lint, tests, couverture bloquante) | B0/M0/A0 | ⬜ |
| X1 | Déploiement staging (API + admin) + migrations auto | B4 | ⬜ |
| X2 | Seed de démo complet et reproductible (§11 du plan) | B7 | ⬜ |

---

## Journal d'avancement

| Date | Lot | Événement |
|---|---|---|
| 2026-07-09 | — | Création du document de suivi ; démarrage du Lot B0 |
| 2026-07-09 | B0 | ✅ Bootstrap backend terminé : NestJS + config zod + enveloppe d'erreur + Prisma + healthchecks + Swagger, 13 tests verts, démarrage réel vérifié |
| 2026-07-09 | B1 | ✅ Auth & comptes terminé : 3 inscriptions, Argon2id, refresh rotatif + détection de vol, verrouillage, reset par code, 4 guards, gel sur doublon d'ordre — 37 tests verts (16 d'intégration sur PostgreSQL) |
| 2026-07-09 | B2 | ✅ Stock terminé : CRUD lots + mouvements motivés, référentiel produits en migration, dispo agrégée, dashboard, seuils gestionnaire, jobs péremption/seuils idempotents — 54 tests verts au total |
| 2026-07-09 | B3 | ✅ Recherche & géo terminé : matrice de compatibilité pure (CGR/PFC inversé/CP), PostGIS (geog générée + GIST), search/blood T1+ trié par distance, banks/nearby sans quantités, search/watch — 84 tests verts au total |
| 2026-07-13 | B4 | ✅ 🏁 **MVP distribution backend terminé** : FSM réservation, FEFO sérialisable, QR JWS ES256 anti-rejeu, plafonds/suspension/promotion T2, jobs expiration, dispo = physique − réservé, recette CdC §15 en e2e — 115 tests verts |
| 2026-07-15 | B4 | Vérification finale post-session (correction lint mineure) : build OK, 115 tests verts confirmés — jalon commité |
| 2026-07-15 | — | Dépôt git initialisé : jalon MVP (B0–B4) commité sur `main`, développement sur `develop` |
| 2026-07-15 | B5 | ✅ Audit & notifications terminé : AuditLog append-only (trigger SQL) + intercepteur global + ACCESS_DENIED, notifications multi-canal branchées sur tout le cycle B1–B4, centre de notifications, dédup anti-spam — 126 tests verts |
| 2026-07-16 | B6 | ✅ Console admin terminée : file de validation avec checklist A.4 bloquante (3 coches signées obligatoires), approve/reject motivés, gestion de confiance tracée, signalements, stats, référentiels à effet réel — 140 tests verts |
| 2026-07-22 | B7 | ✅ **Socle donneur terminé (Volet 2, D1)** : éligibilité et cycle de vie en domaine pur, enregistrement des dons (EF-M7-06), verrou ENF-ETH-03 sur les rendez-vous, profil léger SMS (M15), conversion des dons de compensation (EF-M14-01/04), rappels J-2/J0 — 186 tests verts, aucune régression |
| 2026-07-23 | B8 | ✅ **Mobilisation terminée (Volet 2, D2)** : moteur de sollicitation central (quotas, silence, consentement), alertes de tension ciblées géo+groupe+éligibilité avec arbitrage (bug réel de sur-sollicitation au rappel périodique détecté et corrigé via les tests), badges sur toute visite, contenus éducatifs, réactivation hebdomadaire — 216 tests verts, aucune régression |
| 2026-07-23 | — | Pause sur le backend (B0–B8 tous ✅) ; démarrage du frontend mobile — Lot M0 |
| 2026-07-31 | M0 | ✅ **Bootstrap Flutter terminé** : thème clair/sombre + design tokens, client Dio avec refresh mutex + retry + mapping d'erreurs, stockage sécurisé des jetons, l10n fr, squelette go_router — 2 tests verts, `flutter analyze` propre, app vérifiée visuellement sur émulateur Android |
