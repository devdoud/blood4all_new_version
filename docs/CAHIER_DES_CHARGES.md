# Cahier des charges — Blood4All

**Plateforme numérique de gestion et de réservation de produits sanguins**

| | |
|---|---|
| **Version** | 1.0 |
| **Date** | 9 juillet 2026 |
| **Statut** | Proposé — en attente de validation |
| **Rédaction** | Équipe projet Blood4All |
| **Projet** | Refonte complète (V2) du prototype Blood4All |
| **Documents liés** | Volet 2 — Mobilisation des donneurs (`CAHIER_DES_CHARGES_DONNEURS.md`) |

---

## 1. Contexte et justification

### 1.1 Problématique

Dans de nombreux hôpitaux d'Afrique de l'Ouest, et notamment au Bénin, la recherche d'une poche de sang compatible pour un patient est un processus **manuel, lent et opaque** :

- Le médecin téléphone une à une aux banques de sang pour connaître leurs stocks, sans visibilité consolidée.
- Les banques de sang gèrent leurs stocks sur registres papier ou tableurs, sans alertes de péremption ni de seuil critique.
- Aucune traçabilité numérique ne relie la prescription, la réservation et le retrait effectif d'une poche.
- En situation d'urgence vitale, chaque minute perdue à localiser du sang compatible augmente le risque pour le patient.

### 1.2 Retour d'expérience du prototype (V1)

Un prototype fonctionnel a été développé en 2023 (Flutter + backend Node hébergé sur Vercel). Il a validé l'intérêt du concept — recherche multi-banques, réservation matérialisée par un QR code, scan au retrait — mais son audit technique a révélé des défauts rédhibitoires pour une mise en production :

| Constat V1 | Conséquence | Exigence corrective (réf.) |
|---|---|---|
| Validation TLS désactivée globalement | Vulnérabilité man-in-the-middle | ENF-SEC-01 |
| Jeton d'authentification jamais transmis à l'API | Opérations sensibles accessibles sans authentification | ENF-SEC-02 |
| Hash des mots de passe renvoyés par l'API et journalisés | Fuite de données d'identification | ENF-SEC-04 |
| QR code en texte brut non signé | Réservations falsifiables par n'importe qui | EF-M4-06 |
| Réservation jamais persistée côté serveur | Stock jamais décrémenté ; fonction principale inopérante | EF-M4-01 |
| Aucune persistance de session | Reconnexion à chaque lancement | EF-M1-06 |
| Double state management, double client HTTP, code mort abondant | Maintenance impossible, régressions fréquentes | ENF-MNT-01 |
| Aucun test automatisé | Aucun filet de sécurité | ENF-QUA-01 |

La V2 est une **réécriture complète** (mobile et backend), qui capitalise sur les parcours validés par le prototype et corrige structurellement ces défauts.

### 1.3 Opportunité

- Le taux d'équipement en smartphones du personnel médical est élevé et croissant.
- L'Agence Nationale pour la Transfusion Sanguine (ANTS) et les structures hospitalières cherchent à moderniser la chaîne transfusionnelle.
- Aucune solution locale ne couvre aujourd'hui le triptyque **stock temps réel — réservation sécurisée — traçabilité**.

---

## 2. Objectifs

### 2.1 Objectif général

Mettre à disposition des médecins, des banques de sang et des donneurs une plateforme fiable et sécurisée qui **réduit le temps d'accès à un produit sanguin compatible** et **fiabilise la traçabilité** de la réservation au retrait.

### 2.2 Objectifs spécifiques et indicateurs de succès

| # | Objectif | Indicateur (KPI) | Cible à 6 mois du pilote |
|---|---|---|---|
| O1 | Accélérer la localisation de sang compatible | Temps médian entre recherche et réservation confirmée | < 5 minutes (contre plusieurs heures d'appels) |
| O2 | Fiabiliser les réservations | Taux de réservations honorées (retirées avant expiration) | ≥ 80 % |
| O3 | Réduire les pertes par péremption | Poches périmées / poches enregistrées | Baisse de 20 % dans les banques pilotes |
| O4 | Garantir la traçabilité | Réservations dont le cycle complet est journalisé | 100 % |
| O5 | Adoption | Banques de sang actives / médecins actifs par mois | ≥ 5 banques, ≥ 100 médecins |
| O6 | Fiabilité du service | Disponibilité mensuelle de l'API | ≥ 99,5 % |

---

## 3. Périmètre du projet

### 3.1 Inclus dans la V2

- Application mobile (Android en priorité, iOS ensuite) pour trois profils : **médecin**, **agent de banque de sang**, **donneur/citoyen**.
- Console d'administration web (validation des comptes professionnels, supervision, statistiques).
- Backend API sécurisé, base de données centralisée, notifications push et SMS.
- Gestion de stock par produit sanguin avec péremption et seuils d'alerte.
- Workflow complet de réservation avec QR code **signé et vérifié côté serveur**.
- Journal d'audit complet (traçabilité).

### 3.2 Exclus (reportés en version ultérieure)

- Interfaçage avec les systèmes d'information hospitaliers (SIH) et les automates de laboratoire.
- Paiement en ligne / facturation des poches.
- Gestion du don en mobilité (collectes mobiles) au-delà de l'annonce de campagnes.
- Canal USSD/SMS interactif pour zones sans data (étudié en V3).
- Application web pour les médecins (mobile d'abord).
- Compatibilité phénotypée étendue (Kell, Duffy…) — la V2 gère ABO/RhD.

### 3.3 Hypothèses et contraintes

- **H1** — Les banques de sang pilotes acceptent de saisir leur stock dans l'application (ou via import initial CSV).
- **H2** — La vérification de l'identité professionnelle des médecins (numéro d'ordre) est réalisée par un administrateur, l'ordre des médecins ne proposant pas d'API de vérification.
- **C1** — Connectivité mobile parfois instable : l'application doit tolérer les coupures courtes (voir ENF-DIS-03).
- **C2** — Conformité à la législation béninoise sur les données personnelles (loi n° 2017-20 portant Code du numérique, autorité de contrôle APDP) ; les données de santé sont des données sensibles.
- **C3** — Langue de l'interface : français (V2) ; architecture prête pour l'i18n.
- **C4** — Budget et équipe réduits : les choix techniques privilégient des technologies éprouvées et un hébergement managé.

---

## 4. Acteurs et parties prenantes

| Acteur | Description | Besoins clés |
|---|---|---|
| **Médecin prescripteur** | Praticien hospitalier vérifié (numéro d'ordre national) | Trouver vite du sang compatible, réserver, justifier le retrait |
| **Agent de banque de sang** | Opérateur du stock d'une banque (CNTS/ANTS, hôpital, clinique) | Tenir le stock à jour, valider les réservations, scanner au retrait |
| **Gestionnaire de banque** | Responsable de la structure | Superviser stock et équipe, statistiques, seuils d'alerte |
| **Donneur / citoyen** | Grand public | Savoir où donner, être notifié des besoins urgents, suivre ses dons |
| **Administrateur plateforme** | Équipe Blood4All | Valider les comptes professionnels, superviser, support |
| **ANTS / autorités sanitaires** | Partie prenante institutionnelle | Statistiques agrégées, conformité hémovigilance |

**Rôles techniques (RBAC)** : `DOCTOR`, `BANK_AGENT`, `BANK_MANAGER`, `DONOR`, `ADMIN`. Un compte possède exactement un rôle ; un agent est rattaché à une et une seule banque.

---

## 5. Exigences fonctionnelles

Priorités selon MoSCoW : **M** (Must — indispensable au MVP), **S** (Should — important, V2 complète), **C** (Could — souhaitable), **W** (Won't — hors périmètre V2).

### Module M1 — Comptes et authentification

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M1-01 | Inscription différenciée par profil : médecin (nom, email, téléphone, hôpital, numéro d'ordre national), banque (raison sociale, adresse, géolocalisation, agrément), donneur (nom, téléphone, groupe sanguin déclaratif optionnel) | M |
| EF-M1-02 | Les comptes **médecin** et **banque** sont créés à l'état `EN_ATTENTE_VALIDATION` et activés par un administrateur après contrôle des justificatifs, selon la **procédure de vérification détaillée en annexe A** (faisceau de preuves : carte professionnelle, pièce d'identité, contre-vérification institutionnelle) | M |
| EF-M1-03 | Connexion par email + mot de passe ; verrouillage temporaire après 5 échecs ; réinitialisation du mot de passe par lien/code envoyé par email ou SMS | M |
| EF-M1-04 | Authentification par jetons JWT courts (15 min) + refresh token révocable ; déconnexion = révocation | M |
| EF-M1-05 | Gestion du profil : modification des informations non sensibles, changement de mot de passe, suppression de compte (droit à l'effacement) | S |
| EF-M1-06 | Session persistante : l'utilisateur reste connecté entre deux lancements (stockage sécurisé du refresh token — Keystore/Keychain) | M |
| EF-M1-07 | Authentification à deux facteurs (OTP SMS) pour les comptes banque | C |
| EF-M1-08 | **Niveaux de confiance** des comptes médecin (T0 / T1 / T2, annexe A.3) : les droits de recherche et de réservation, les plafonds et l'éligibilité à la confirmation automatique sont attachés au niveau ; toute promotion ou rétrogradation est motivée, notifiée et journalisée | M |
| EF-M1-09 | **Re-vérification annuelle** des comptes médecin (annexe A.6), alignée sur la publication du tableau de l'ordre, avec période de grâce de 30 jours ; un compte non re-vérifié est rétrogradé (perte de la recherche/réservation jusqu'à régularisation) | S |
| EF-M1-10 | **Signalement d'anomalie** par les banques sur toute réservation ; deux signalements émanant de banques distinctes entraînent un gel préventif automatique du compte médecin et une revue admin sous 24 h | S |
| EF-M1-11 | Notification au titulaire et re-authentification complète à chaque connexion depuis un nouvel appareil | S |

**User story représentative** — *En tant que médecin, je m'inscris avec mon numéro d'ordre ; je suis informé que mon compte sera activé après vérification (< 48 h ouvrées) ; je reçois une notification à l'activation.*
**Critères d'acceptation** : un compte non validé ne peut ni rechercher ni réserver ; l'administrateur voit la pièce justificative ; le refus est motivé et notifié.

### Module M2 — Gestion de stock (banque de sang)

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M2-01 | Enregistrement d'un lot : produit (CGR, PFC, CP — voir §6.1), groupe ABO/RhD, quantité en poches, volume unitaire, date de prélèvement, **date de péremption calculée automatiquement** (modifiable) | M |
| EF-M2-02 | Modification et sortie de stock (utilisation locale, transfert, destruction) avec motif obligatoire | M |
| EF-M2-03 | Tableau de bord : stock par produit et groupe, poches réservées, poches proches de la péremption (< 7 jours en évidence) | M |
| EF-M2-04 | Seuils d'alerte configurables par groupe sanguin ; notification au gestionnaire quand le stock passe sous le seuil | S |
| EF-M2-05 | Décrément **automatique** du stock à la confirmation du retrait (scan) — jamais de décrément manuel pour une réservation | M |
| EF-M2-06 | Les poches périmées sont automatiquement retirées des résultats de recherche et signalées à la banque | M |
| EF-M2-07 | Import initial du stock par fichier CSV | C |
| EF-M2-08 | Historique des mouvements de stock consultable et exportable | S |

### Module M3 — Recherche de produits sanguins (médecin)

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M3-01 | Recherche par : groupe sanguin du **patient**, type de produit, quantité de poches ; le système interroge le stock temps réel de toutes les banques actives | M |
| EF-M3-02 | Le moteur propose par défaut les poches du groupe exact **et les groupes compatibles** selon la matrice §6.2, clairement distingués | M |
| EF-M3-03 | Résultats présentés en **liste et sur une carte interactive** (bascule en un geste) : chaque banque compatible apparaît comme un repère sur la carte avec sa disponibilité ; tri par distance depuis la position du médecin (ou l'adresse de son hôpital si la géolocalisation est refusée) ; distance et temps de trajet estimé affichés pour chaque résultat | M |
| EF-M3-04 | Niveau d'urgence de la demande : urgence vitale immédiate / urgence vitale / urgence relative ; l'urgence est visible par la banque et priorise la file | S |
| EF-M3-05 | Si aucun résultat : suggestion des groupes compatibles disponibles et option « alerte-moi si du stock devient disponible » (24 h) | S |
| EF-M3-06 | Historique des recherches et réservations du médecin | S |
| EF-M3-07 | Rayon de recherche ajustable (défaut 25 km, extensible à tout le territoire) ; itinéraire vers la banque ouvert dans l'application de navigation du téléphone ; la position n'est utilisée qu'au moment de la recherche, jamais suivie en arrière-plan | M |
| EF-M3-08 | **Classification de l'information** (annexe A.7) : les niveaux de stock chiffrés ne sont accessibles qu'aux médecins vérifiés (T1 minimum), via la recherche ; le grand public et les donneurs ne voient jamais de quantités — au mieux un indicateur de tension agrégé (« besoin en O− ») | M |

### Module M4 — Réservation et retrait

Cœur du produit. Cycle de vie détaillé en §6.3.

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M4-01 | La réservation est **créée et persistée côté serveur** : patient (nom, âge, sexe, service), produit, groupe, quantité, banque cible, médecin demandeur, urgence | M |
| EF-M4-02 | À la création, les poches correspondantes passent à l'état `RÉSERVÉ` (décomptées du stock disponible, pas du stock physique) | M |
| EF-M4-03 | La banque reçoit une notification et **confirme ou refuse** (motif obligatoire) sous un délai cible dépendant de l'urgence ; en urgence vitale immédiate, confirmation automatique si le stock le permet **et uniquement pour un médecin de niveau de confiance T2 (annexe A.3), dans la limite de ses plafonds** | M |
| EF-M4-04 | Toute réservation confirmée a une **durée de validité** (par défaut 12 h, configurable par banque) ; à expiration, le stock est automatiquement libéré et le médecin notifié | M |
| EF-M4-05 | Le médecin reçoit un **QR code** et un code alphanumérique court de secours (saisie manuelle si caméra indisponible) | M |
| EF-M4-06 | Le QR contient **uniquement l'identifiant de réservation signé** (JWS) — aucune donnée médicale en clair ; le scan déclenche une **vérification serveur** qui renvoie les détails et le statut ; un QR déjà utilisé, expiré ou falsifié est rejeté avec un message explicite | M |
| EF-M4-07 | Au retrait : l'agent scanne, vérifie l'identité du porteur, confirme ; le stock physique est décrémenté, la réservation passe à `RETIRÉE`, le médecin est notifié | M |
| EF-M4-08 | Annulation possible par le médecin tant que la réservation n'est pas retirée ; le stock est libéré immédiatement | M |
| EF-M4-09 | Retrait partiel (moins de poches que réservé) avec ajustement du stock et mention au journal | C |
| EF-M4-10 | **Plafonds de réservation** par médecin : nombre de réservations actives simultanées et nombre par 24 h (défauts : 3 actives, 5/24 h — paramétrables par niveau de confiance) ; au-delà, blocage doux avec message explicite et possibilité de demande exceptionnelle validée manuellement par la banque | M |

**User story représentative** — *En tant qu'agent de banque, quand je scanne un QR de réservation, je vois en moins de 3 secondes : le statut (valide / expirée / déjà retirée / falsifiée), le patient, le médecin, le produit et la quantité ; je confirme le retrait en un geste.*

### Module M5 — Traçabilité et audit

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M5-01 | Journal d'audit **append-only** : toute création/modification de stock, réservation, changement d'état, scan, connexion sensible — horodaté, avec auteur et adresse d'origine | M |
| EF-M5-02 | Chaque réservation expose sa chronologie complète (créée → confirmée → retirée/expirée/annulée, par qui, quand) | M |
| EF-M5-03 | Export des journaux (CSV) par l'administrateur et, pour son périmètre, par le gestionnaire de banque | S |
| EF-M5-04 | Conservation des journaux : 5 ans minimum (aligné sur les exigences d'hémovigilance) | S |

### Module M6 — Notifications

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M6-01 | Notifications push (FCM) : nouvelle réservation (banque), confirmation/refus/expiration (médecin), validation de compte, stock sous seuil | M |
| EF-M6-02 | Repli SMS pour les événements critiques (confirmation de réservation, code de retrait) si le push échoue | S |
| EF-M6-03 | Centre de notifications dans l'application avec historique | S |
| EF-M6-04 | Préférences de notification par utilisateur | C |

### Module M7 — Espace donneur et campagnes

> **Note (v1.0)** : ce module est refondu et considérablement étendu par le **Volet 2 — Mobilisation des donneurs** (`CAHIER_DES_CHARGES_DONNEURS.md`), qui fait foi. Le tableau ci-dessous est conservé pour référence historique.

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M7-01 | Annuaire des banques de sang : carte et liste, horaires, contact, itinéraire | M |
| EF-M7-02 | Publication de **campagnes de collecte** par les banques (lieu, dates, groupes recherchés) ; les donneurs à proximité sont notifiés | S |
| EF-M7-03 | Appels urgents ciblés : « besoin de O- à Cotonou » notifié aux donneurs du groupe concerné ayant opté pour ces alertes | S |
| EF-M7-04 | Carnet de don : historique déclaratif des dons, rappel d'éligibilité à date (délai inter-dons §6.5) | C |
| EF-M7-05 | Auto-test d'éligibilité au don (questionnaire indicatif, non médical) | C |
| EF-M7-06 | Prise de rendez-vous de don en ligne | W (V3) |

### Module M8 — Administration et reporting

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M8-01 | Console web admin : file de validation des comptes professionnels avec justificatifs, activation/suspension/refus motivé | M |
| EF-M8-02 | Supervision : banques actives, volumétrie des réservations, taux de retrait, alertes | S |
| EF-M8-03 | Statistiques agrégées et anonymisées exportables pour les autorités sanitaires (stocks nationaux par groupe, tensions, péremptions) | S |
| EF-M8-04 | Gestion du référentiel : types de produits, durées de conservation, paramètres globaux | S |

---

## 6. Règles métier

### 6.1 Produits sanguins et durées de conservation

| Produit | Code | Conservation | Durée de vie (défaut) |
|---|---|---|---|
| Concentré de globules rouges | CGR | +2 °C à +6 °C | 42 jours |
| Plasma frais congelé | PFC | ≤ −25 °C | 12 mois (6 h après décongélation) |
| Concentré plaquettaire | CP | +20 °C à +24 °C sous agitation | 5 jours |
| Sang total | ST | +2 °C à +6 °C | 35 jours (CPDA-1) |

Les durées sont un **référentiel paramétrable** (EF-M8-04) ; la date de péremption proposée = date de prélèvement + durée du produit.

### 6.2 Compatibilité ABO/RhD — concentrés de globules rouges

Receveur en ligne, donneurs compatibles en colonne :

| Receveur \ Donneur | O− | O+ | A− | A+ | B− | B+ | AB− | AB+ |
|---|---|---|---|---|---|---|---|---|
| **O−** | ✔ | — | — | — | — | — | — | — |
| **O+** | ✔ | ✔ | — | — | — | — | — | — |
| **A−** | ✔ | — | ✔ | — | — | — | — | — |
| **A+** | ✔ | ✔ | ✔ | ✔ | — | — | — | — |
| **B−** | ✔ | — | — | — | ✔ | — | — | — |
| **B+** | ✔ | ✔ | — | — | ✔ | ✔ | — | — |
| **AB−** | ✔ | — | ✔ | — | ✔ | — | ✔ | — |
| **AB+** | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |

⚠️ Pour le **plasma**, la logique est inversée (AB donneur universel, O receveur universel) : le moteur de compatibilité applique la matrice propre à chaque type de produit. La recherche affiche toujours en premier le groupe iso (identique), puis les compatibles, et rappelle que la décision transfusionnelle finale relève du médecin et des contrôles pré-transfusionnels de la banque.

### 6.3 Cycle de vie d'une réservation

```
                 création (médecin)
                        │
                        ▼
                 EN_ATTENTE ──────refus (banque, motivé)──────► REFUSÉE
                        │
             confirmation (banque)
   [auto si urgence vitale immédiate et stock OK]
                        │
                        ▼
                  CONFIRMÉE ──────délai dépassé──────► EXPIRÉE (stock libéré)
                        │                 ▲
                 scan + confirmation      │
                   du retrait (agent)     │
                        │           annulation (médecin)
                        ▼                 │
                    RETIRÉE          ANNULÉE (stock libéré)
```

Règles :
- `EN_ATTENTE` et `CONFIRMÉE` immobilisent le stock disponible (pas le stock physique).
- Seul le passage à `RETIRÉE` décrémente le stock physique.
- Toute transition est journalisée (EF-M5-01) et notifiée aux parties concernées.
- Une réservation `RETIRÉE`, `EXPIRÉE`, `ANNULÉE` ou `REFUSÉE` est terminale ; son QR devient définitivement invalide.

### 6.4 Règles de stock

- Stock **disponible** = stock physique − poches réservées (EN_ATTENTE + CONFIRMÉE). La recherche n'expose que le disponible.
- Une poche dont la péremption est ≤ 24 h ne peut plus être réservée.
- Passage sous seuil → alerte gestionnaire (EF-M2-04) ; stock nul sur un groupe → suggestion de campagne ciblée (EF-M7-03).

### 6.5 Éligibilité au don (référentiel indicatif V2)

- Âge 18–60 ans, poids ≥ 50 kg.
- Délai minimal entre deux dons de sang total : 8 semaines (max. 4 dons/an femme, 6 dons/an homme).
- Le questionnaire in-app (EF-M7-05) est informatif : l'éligibilité définitive est toujours déterminée par la banque lors de l'entretien pré-don.

---

## 7. Exigences non fonctionnelles

### 7.1 Sécurité

| Réf. | Exigence |
|---|---|
| ENF-SEC-01 | TLS 1.2+ obligatoire, **validation stricte des certificats** (aucun contournement en production) ; certificate pinning sur l'API en option durcie |
| ENF-SEC-02 | Toute route API (hors inscription/connexion) exige un JWT valide ; contrôle d'accès par rôle **et par ressource** (une banque n'accède qu'à son stock ; un médecin qu'à ses réservations) vérifié côté serveur |
| ENF-SEC-03 | Mots de passe : hachage Argon2id (ou bcrypt coût ≥ 12), politique de robustesse (≥ 10 caractères), aucune transmission ni journalisation en clair |
| ENF-SEC-04 | Les réponses API n'exposent **jamais** les champs sensibles (hash de mot de passe, jetons d'autrui) ; DTO de sortie explicites |
| ENF-SEC-05 | QR codes signés (JWS, clé serveur) à usage unique, validés en ligne ; horodatage et anti-rejeu |
| ENF-SEC-06 | Secrets applicatifs hors du dépôt Git (variables d'environnement / coffre) ; rotation documentée |
| ENF-SEC-07 | Stockage mobile : jetons dans Keystore (Android) / Keychain (iOS) ; aucune donnée patient persistée en clair sur l'appareil |
| ENF-SEC-08 | Journalisation de sécurité (connexions, échecs, actions admin) ; limitation de débit (rate limiting) sur l'authentification et la recherche |
| ENF-SEC-09 | Conformité cible **OWASP MASVS-L1** (mobile) et OWASP ASVS niveau 2 (API) ; test d'intrusion avant mise en production |

### 7.2 Protection des données et conformité

| Réf. | Exigence |
|---|---|
| ENF-CNF-01 | Conformité à la loi n° 2017-20 (Code du numérique du Bénin) ; déclaration/autorisation auprès de l'APDP pour le traitement de données de santé avant le pilote |
| ENF-CNF-02 | Minimisation : seules les données patient strictement nécessaires à la délivrance sont collectées (pas de dossier médical) |
| ENF-CNF-03 | Consentement explicite à l'inscription ; politique de confidentialité accessible in-app ; registre des traitements tenu à jour |
| ENF-CNF-04 | Droits des personnes : accès, rectification, effacement (avec conservation des journaux d'audit pseudonymisés) |
| ENF-CNF-05 | Chiffrement au repos de la base de données ; sauvegardes chiffrées ; hébergement offrant des garanties contractuelles de protection des données |
| ENF-CNF-06 | Purge/pseudonymisation des données patient des réservations terminées après 12 mois (hors journal d'audit §EF-M5-04) |

### 7.3 Performance et disponibilité

| Réf. | Exigence |
|---|---|
| ENF-PRF-01 | Recherche de stock : réponse < 2 s (P95) ; vérification d'un QR au scan : < 3 s (P95) |
| ENF-PRF-02 | Capacité initiale : 50 banques, 2 000 utilisateurs actifs, 500 réservations/jour — avec marge ×10 sans refonte |
| ENF-DIS-01 | Disponibilité API ≥ 99,5 % mensuel ; supervision et alerting (uptime, erreurs, latence) |
| ENF-DIS-02 | Sauvegardes quotidiennes automatiques, rétention 30 jours, restauration testée (RPO ≤ 24 h, RTO ≤ 4 h) |
| ENF-DIS-03 | Tolérance réseau mobile : nouvelle tentative automatique, messages d'erreur explicites, consultation hors-ligne du dernier état connu (lecture seule) ; aucune écriture critique en file locale (la réservation exige le réseau) |

### 7.4 Utilisabilité et accessibilité

| Réf. | Exigence |
|---|---|
| ENF-UX-01 | Parcours critiques en un minimum d'étapes : recherche → réservation ≤ 4 écrans ; scan → confirmation retrait ≤ 2 gestes |
| ENF-UX-02 | Interface en français, terminologie médicale validée par un professionnel de la transfusion ; libellés sans jargon technique |
| ENF-UX-03 | Contrastes conformes WCAG 2.1 AA ; tailles de police adaptables ; cibles tactiles ≥ 48 dp |
| ENF-UX-04 | Design system unique (couleurs, typographie, composants) documenté ; thèmes clair et sombre |
| ENF-UX-05 | Test utilisateur avec ≥ 5 médecins et ≥ 3 agents de banque avant le gel du MVP |

### 7.5 Compatibilité et maintenance

| Réf. | Exigence |
|---|---|
| ENF-CMP-01 | Android 8.0+ (API 26) ; iOS 14+ ; console admin : navigateurs evergreen |
| ENF-MNT-01 | Un seul framework d'état (Riverpod), un seul client HTTP (Dio), architecture en couches documentée ; zéro code mort à la livraison |
| ENF-QUA-01 | Couverture de tests : ≥ 80 % sur la logique métier backend, tests widget sur les parcours critiques mobile, tests d'intégration API automatisés en CI |
| ENF-MNT-02 | Dépendances maintenues uniquement (pas de paquet abandonné) ; politique de mise à jour trimestrielle |

---

## 8. Architecture technique cible

### 8.1 Vue d'ensemble

```
┌─────────────────┐     ┌──────────────────┐
│  App mobile     │     │  Console admin    │
│  Flutter        │     │  Web (React ou    │
│  (méd./banque/  │     │  Flutter Web)     │
│   donneur)      │     └────────┬─────────┘
└────────┬────────┘              │
         │        HTTPS / JSON   │
         ▼                       ▼
┌─────────────────────────────────────────┐
│         API REST (NestJS/TypeScript)     │
│  Auth JWT · RBAC · Validation · Audit    │
├─────────────────────────────────────────┤
│ PostgreSQL │ Redis (cache/  │ Stockage   │
│ (Prisma)   │ files, jobs)   │ objets     │
└─────────────────────────────────────────┘
         │                 │
         ▼                 ▼
   FCM (push)        Passerelle SMS
```

### 8.2 Application mobile

- **Flutter** (Dart 3), architecture en couches : `presentation / application / domain / data`.
- État : **Riverpod** exclusivement (pas de GetX). Navigation : **go_router** avec table de routes centralisée et gardes d'authentification.
- Réseau : **Dio** unique, intercepteurs (jeton, retry, journalisation en debug uniquement) ; modèles sérialisés par `freezed` + `json_serializable` (aucune liste positionnelle).
- Scan : **mobile_scanner** (maintenu) ; génération QR : `qr_flutter`.
- Cartographie : carte interactive intégrée — **flutter_map** (OpenStreetMap, sans coût de licence) ou Google Maps SDK ; géolocalisation via `geolocator`, permission demandée en contexte d'usage.
- Stockage sécurisé : `flutter_secure_storage`.

### 8.3 Backend

- **NestJS (TypeScript)** + **PostgreSQL** + **Prisma** ; validation systématique des entrées (class-validator), DTO de sortie explicites (ENF-SEC-04).
- Requêtes géospatiales : extension **PostGIS** (banques dans un rayon donné, tri par distance calculé côté serveur).
- Jobs planifiés : expiration des réservations, alertes de péremption et de seuil (BullMQ/Redis).
- Documentation **OpenAPI** générée et publiée ; versionnage d'API (`/api/v1`).

### 8.4 Hébergement et environnements

- Trois environnements : `dev`, `staging` (recette), `production` — données de production jamais copiées en clair hors production.
- Hébergement managé (ex. Railway/Render/Scaleway + PostgreSQL managé) avec sauvegardes automatiques ; nom de domaine dédié et certificats gérés.
- CI/CD : GitHub Actions — lint, tests, build à chaque PR ; déploiement automatique en staging, manuel avec approbation en production.

---

## 9. Modèle de données (entités principales)

| Entité | Attributs clés | Relations |
|---|---|---|
| `User` | id, rôle, email, téléphone, hash mdp, statut (en_attente/actif/suspendu) | 1–1 profil selon rôle |
| `DoctorProfile` | nom, prénom, hôpital, numéro d'ordre, justificatif | → User |
| `BloodBank` | nom, adresse, géoloc (lat/lng), agrément, horaires, délai de validité des réservations | 1–N agents, 1–N lots |
| `BankAgent` | fonction (agent/gestionnaire) | → User, → BloodBank |
| `DonorProfile` | groupe déclaré, préférences d'alerte, historique de dons | → User |
| `BloodProduct` (référentiel) | code (CGR/PFC/CP/ST), durée de vie, matrice de compatibilité | — |
| `StockLot` | banque, produit, groupe ABO/RhD, quantité, date prélèvement, date péremption, statut | → BloodBank, → BloodProduct |
| `Reservation` | patient (nom, âge, sexe, service), produit, groupe, quantité, urgence, statut, expire_le | → Doctor, → BloodBank, → lots réservés |
| `QrToken` | réservation, jti (anti-rejeu), signé_le, utilisé_le | → Reservation |
| `Campaign` | banque, lieu, période, groupes recherchés | → BloodBank |
| `Notification` | destinataire, type, contenu, canal, lu_le | → User |
| `AuditLog` | horodatage, acteur, action, entité, données avant/après (append-only) | — |

---

## 10. Spécification API (grandes lignes)

| Ressource | Endpoints principaux |
|---|---|
| Auth | `POST /auth/register/{role}` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `POST /auth/password-reset` |
| Stock | `GET/POST /banks/{id}/stock` · `PATCH/DELETE /banks/{id}/stock/{lotId}` · `GET /banks/{id}/stock/movements` |
| Recherche | `POST /search/blood` (groupe patient, produit, quantité, position, rayon) → disponibilités compatibles triées par distance · `GET /banks/nearby?lat=&lng=&radius=` (banques proches, pour la carte) |
| Réservations | `POST /reservations` · `GET /reservations/{id}` · `POST /reservations/{id}/confirm` · `/refuse` · `/cancel` · `POST /reservations/{id}/withdraw` (scan) |
| QR | `POST /qr/verify` (JWS) → statut + détails si habilité |
| Campagnes | `GET/POST /campaigns` · alertes ciblées |
| Admin | `GET /admin/accounts/pending` · `POST /admin/accounts/{id}/approve|reject` · `GET /admin/stats` |

Toutes les routes (hors auth) exigent `Authorization: Bearer` ; erreurs normalisées `{ code, message, details }` ; pagination standard `?page=&limit=`.

---

## 11. Parcours utilisateurs et écrans

**Médecin** : Splash → Connexion → Accueil recherche → Résultats en liste **ou sur carte** (banques compatibles, distance, itinéraire) → Formulaire patient → Récapitulatif → Suivi de réservation (statut temps réel) → QR / code de retrait → Historique.

**Agent de banque** : Connexion → Tableau de bord stock → Réservations entrantes (accepter/refuser) → Scanner → Fiche de retrait (vérification) → Confirmation → Mouvements de stock.

**Donneur** : Onboarding (3 écrans max, montrable une seule fois) → Carte des banques → Campagnes & alertes → Carnet de don → Profil.

**Admin (web)** : Connexion → File de validation des comptes → Détail justificatif → Supervision/statistiques → Référentiels.

Maquettes haute-fidélité (Figma) à livrer et valider **avant** le développement (livrable L2).

---

## 12. Qualité et processus de développement

- **Git** : branches `main` (production) / `develop` / branches de fonctionnalité ; PR obligatoire avec revue ; messages de commit conventionnels.
- **Definition of Done** : code revu, tests écrits et verts en CI, lint sans erreur, documentation API à jour, critères d'acceptation de la story validés en staging.
- **Tests** : unitaires (règles métier : compatibilité, cycle de réservation, péremption), intégration API, widgets Flutter sur les parcours critiques, tests exploratoires à chaque fin de sprint.
- **Suivi** : backlog priorisé (MoSCoW), sprints de 2 semaines, démo de fin de sprint aux parties prenantes, journal de décisions.

---

## 13. Planning prévisionnel

| Phase | Contenu | Durée | Jalon de sortie |
|---|---|---|---|
| **P0 — Cadrage** | Validation du présent cahier des charges, comité projet, dossier APDP initié | 2 sem. | CdC signé |
| **P1 — Conception** | Maquettes Figma testées auprès d'utilisateurs, architecture détaillée, contrat OpenAPI | 4 sem. | Maquettes + contrat API validés |
| **P2 — MVP** | Modules M1–M6 (exigences *Must*), console admin minimale, CI/CD, tests | 10–12 sem. | MVP recetté en staging |
| **P3 — Pilote** | Déploiement avec 2–3 banques et ~20 médecins, support rapproché, corrections, mesure des KPI | 6 sem. | Bilan pilote (go/no-go) |
| **P4 — V2 complète** | Exigences *Should* (urgences, campagnes, SMS, exports), durcissement sécurité + pentest, publication stores | 8 sem. | Mise en production générale |

Total indicatif : **7 à 8 mois**. Les exigences *Could* alimentent la roadmap V2.x ; le canal USSD et l'interop SIH la V3.

**Équipe type** : 1 chef de projet / product owner (mi-temps), 1 designer UX/UI (P1 + support), 2 développeurs (mobile, backend), 1 QA (à partir de P2), 1 expert métier transfusion (consultatif), 1 référent protection des données.

---

## 14. Livrables

| Réf. | Livrable |
|---|---|
| L1 | Cahier des charges validé (présent document) |
| L2 | Maquettes Figma + design system |
| L3 | Contrat d'API OpenAPI |
| L4 | Code source mobile + backend + console admin (dépôts Git, CI/CD) |
| L5 | Application Android signée (AAB) publiée ; build iOS (TestFlight puis App Store) |
| L6 | Documentation : installation/exploitation, guide administrateur, guides utilisateur (médecin, banque) |
| L7 | Rapport de tests + rapport de test d'intrusion |
| L8 | Dossier de conformité APDP (registre des traitements, politique de confidentialité, AIPD) |
| L9 | Rapport de bilan du pilote (KPI mesurés) |

---

## 15. Recette et critères d'acceptation globaux

La recette est prononcée lorsque :

1. 100 % des exigences *Must* sont démontrées en staging sur un scénario de bout en bout : inscription médecin → validation admin → saisie de stock banque → recherche → réservation → confirmation → scan → retrait → journaux d'audit complets.
2. Les scénarios d'échec sont conformes : QR falsifié rejeté, réservation expirée libère le stock, compte non validé bloqué, panne réseau gérée proprement.
3. Les seuils ENF-PRF et ENF-QUA sont mesurés et atteints ; aucun défaut bloquant ou majeur ouvert.
4. Le test d'intrusion ne révèle aucune vulnérabilité critique ou élevée non corrigée.
5. Les livrables L2–L8 sont fournis et acceptés.

---

## 16. Risques et mitigation

| Risque | Prob. | Impact | Mitigation |
|---|---|---|---|
| Faible adoption par les banques (saisie de stock perçue comme une charge) | Élevée | Critique | Co-conception avec les banques pilotes, import CSV, UX de saisie < 30 s/lot, accompagnement sur site |
| Stock affiché non fiable (saisie non tenue à jour) | Moyenne | Critique | Décrément automatique au retrait, alertes de péremption, indicateur de fraîcheur des données, rappels |
| Vérification des médecins lente ou contournée | Moyenne | Élevé | Workflow admin outillé (EF-M8-01), SLA 48 h, contrôle par échantillon |
| Connectivité insuffisante sur le terrain | Moyenne | Moyen | Code de retrait alphanumérique de secours, tolérance réseau (ENF-DIS-03), étude USSD en V3 |
| Non-conformité données de santé | Faible | Critique | Dossier APDP dès P0, minimisation (ENF-CNF-02), référent dédié |
| Dérive de périmètre | Élevée | Moyen | MoSCoW contractuel, toute évolution passe par avenant au backlog |
| Dépendance à un prestataire SMS/push | Faible | Moyen | Abstraction du canal de notification, double fournisseur possible |

---

## 17. Glossaire

| Terme | Définition |
|---|---|
| **ABO / RhD** | Systèmes de groupes sanguins déterminant la compatibilité transfusionnelle |
| **ANTS** | Agence Nationale pour la Transfusion Sanguine (Bénin) |
| **APDP** | Autorité de Protection des Données à caractère Personnel (Bénin) |
| **CGR / PFC / CP / ST** | Concentré de globules rouges / Plasma frais congelé / Concentré plaquettaire / Sang total |
| **Hémovigilance** | Surveillance et traçabilité de la chaîne transfusionnelle, de la collecte au receveur |
| **JWS / JWT** | Signature/jeton JSON sécurisés utilisés pour l'authentification et les QR codes |
| **MoSCoW** | Méthode de priorisation : Must / Should / Could / Won't |
| **MASVS / ASVS** | Référentiels de sécurité OWASP pour applications mobiles / API |
| **RBAC** | Contrôle d'accès fondé sur les rôles |
| **RPO / RTO** | Perte de données maximale admissible / durée maximale d'interruption |

---

## Annexe A — Dispositif de vérification de l'identité professionnelle des médecins

### A.1 Le problème et le modèle de menace

L'application est publiquement téléchargeable : n'importe qui peut créer un compte et **prétendre** être médecin. Or la capacité de recherche et de réservation est sensible : elle expose les stocks et permet d'immobiliser des poches. La question n'est donc pas « comment cacher l'application » mais « comment attacher ces capacités à une identité professionnelle prouvée, et limiter les dégâts si la preuve est contournée ».

| Menace | Ce qu'elle permettrait | Parade principale |
|---|---|---|
| Inscription avec un faux numéro d'ordre ou de faux documents | Recherche + réservations fictives | Vérification documentaire croisée (A.4) |
| Usurpation d'un vrai médecin (les numéros d'ordre sont devinables/publics) | Idem, avec imputation à un tiers innocent | Pièce d'identité + contre-vérification institutionnelle (A.4) |
| Compte partagé ou délégué (secrétaire, proche) | Actions non imputables au titulaire | Alerte nouvel appareil (EF-M1-11), charte d'usage, audit nominatif |
| Compte volé (téléphone, mot de passe) | Réservations malveillantes au nom du médecin | Re-authentification sur nouvel appareil, révocation des sessions |
| Médecin radié ou suspendu conservant son accès | Capacité indue | Re-vérification annuelle (A.6) |
| **« Assèchement » du stock par réservations fictives** — le risque systémique majeur | Pénurie artificielle : des poches immobilisées ne sont plus trouvables par les vrais médecins | Plafonds, expiration automatique, suspension sur taux d'expiration, confirmation humaine par la banque (A.6, A.7) |

### A.2 Principe directeur : la défense en profondeur

Dans un contexte sans registre professionnel interrogeable en ligne, **aucun mécanisme ne prouve parfaitement qu'un utilisateur est médecin**. Le dispositif repose donc sur trois couches cumulatives : (1) prouver l'identité à l'entrée par un **faisceau de preuves**, (2) **surveiller en continu** le comportement des comptes, (3) **borner les dégâts** d'un compte frauduleux.

Il s'appuie de plus sur un atout structurel du domaine : la chaîne se termine toujours par un **retrait physique dans une banque de sang, en face d'un agent** qui vérifie l'identité du porteur. Une fraude complète exige donc de se présenter en personne — coûteux, risqué et traçable. L'objectif de conception est de rendre la fraude **plus coûteuse que son bénéfice**, pas de la rendre théoriquement impossible ; et de garantir qu'une réservation frauduleuse **n'aboutit jamais à une remise de sang** et **libère automatiquement le stock** qu'elle immobilise.

### A.3 Niveaux de confiance des comptes médecin

| Niveau | Condition d'obtention | Droits |
|---|---|---|
| **T0 — Inscrit** | Dossier soumis, en attente | Aucune recherche, aucune réservation ; écran « compte en attente » |
| **T1 — Vérifié documentaire** | Dossier validé par un administrateur (procédure A.4) | Recherche + réservation avec plafonds standards (EF-M4-10) ; **jamais de confirmation automatique** : toute réservation passe par la validation humaine de la banque |
| **T2 — Vérifié institutionnel** | T1 **+** confirmation par le canal institutionnel (A.5), **ou** T1 + historique sain (≥ 5 retraits honorés sur 6 mois, aucun signalement) | Plafonds relevés ; éligible à la confirmation automatique en urgence vitale immédiate (EF-M4-03) |

Rétrogradation ou suspension possibles à tout moment sur les signaux de A.6. Toute décision est motivée, notifiée au titulaire et journalisée (EF-M5-01).

### A.4 Vérification documentaire à l'inscription (T0 → T1)

Pièces exigées dans le formulaire d'inscription : numéro d'ordre national, photo de la carte professionnelle (ONMB), pièce d'identité officielle, hôpital et service d'exercice, téléphone.

**Checklist administrateur** — outillée dans la console (EF-M8-01), chaque point coché étant journalisé avec l'identité du vérificateur :

1. Cohérence du format du numéro d'ordre et **concordance des noms** entre les trois pièces (carte, identité, formulaire).
2. Recherche du praticien dans le **tableau de l'ordre** le plus récent disponible (publication de l'ONMB).
3. **Contre-vérification institutionnelle** : appel au standard officiel de l'hôpital déclaré — numéro obtenu de façon indépendante, jamais celui fourni par le demandeur — pour confirmer que le praticien y exerce.
4. **Unicité** : le numéro d'ordre n'est associé à aucun autre compte ; une tentative de doublon gèle les deux comptes le temps de l'enquête (le doublon est un signal fort d'usurpation).
5. Décision sous 48 h ouvrées ; refus motivé et notifié ; re-soumission possible avec pièces complémentaires.

### A.5 Canal institutionnel (→ T2) : la voie qui passe à l'échelle

La vérification individuelle ne tient pas à grande échelle ; la confiance s'établit plus efficacement **au niveau des institutions** :

- **Conventions hôpitaux** : la direction médicale d'un établissement partenaire transmet la liste signée de ses prescripteurs habilités ; leurs comptes sont créés ou promus T2 en lot, avec mise à jour semestrielle (arrivées/départs). C'est le canal prioritaire du pilote.
- **Démarche ONMB** : convention avec l'ordre pour obtenir le tableau officiel sous forme exploitable (même un PDF/CSV annuel) et, à terme, un canal de confirmation. L'argument est réciproque : la plateforme donne à l'ordre une traçabilité inédite des prescriptions transfusionnelles.
- **Promotion sur historique** : un compte T1 avec ≥ 5 retraits honorés sur 6 mois et aucun signalement est promu T2 automatiquement (seuils paramétrables, promotion révocable).

### A.6 Contrôles continus (après l'entrée)

- **Re-vérification annuelle** (EF-M1-09), alignée sur le tableau de l'ordre : pièce à jour ou confirmation institutionnelle ; période de grâce de 30 jours puis rétrogradation.
- **Plafonds** (EF-M4-10) : réservations actives simultanées et réservations/24 h, différenciés par niveau de confiance.
- **Signaux automatiques** : taux de réservations expirées > 50 % sur les 10 dernières → suspension automatique de la capacité de réservation + revue admin ; vélocité anormale ; géographie incohérente (réservations quasi simultanées dans des villes distantes).
- **Signalement par les banques** (EF-M1-10) : chaque fiche de réservation côté banque comporte « Signaler une anomalie » ; deux signalements de banques distinctes → gel préventif + revue sous 24 h.
- **Sécurité du compte** : notification et re-authentification sur nouvel appareil (EF-M1-11) ; rappel systématique à l'agent, sur l'écran de retrait, de vérifier l'identité physique du porteur (EF-M4-07).

### A.7 Confinement : classification de l'information et verrous

| Information | Public / donneur | Médecin T1+ | Banque | Admin |
|---|---|---|---|---|
| Existence, localisation, horaires des banques | ✔ | ✔ | ✔ | ✔ |
| Niveaux de stock chiffrés | — (au mieux : indicateur de tension agrégé) | ✔ (via la recherche) | ✔ (les siens) | ✔ |
| Détails d'une réservation | — | ✔ (les siennes) | ✔ (les siennes) | ✔ |

Trois verrous bornent le pire scénario (compte frauduleux passé au travers de A.4) : les **plafonds** limitent le volume immobilisable ; l'**expiration automatique** (EF-M4-04) rend l'immobilisation temporaire ; la **confirmation humaine** de la banque (hors T2/urgence vitale) et le **contrôle d'identité physique au retrait** empêchent toute remise de sang indue.

### A.8 Indicateurs de pilotage du dispositif

| Indicateur | Cible |
|---|---|
| Délai médian de validation des dossiers médecin | < 48 h ouvrées |
| Part des comptes T2 parmi les médecins actifs | ≥ 60 % à la fin du pilote |
| Taux de réservations expirées (global) | < 20 % (O2 du §2.2) |
| Signalements banques instruits sous 24 h | 100 % |
| Retraits frauduleux avérés | **0** — le point de contrôle physique doit rester infranchissable |

---

## Validation

| Rôle | Nom | Date | Signature |
|---|---|---|---|
| Commanditaire / Product Owner | | | |
| Référent médical (transfusion) | | | |
| Responsable technique | | | |
| Référent protection des données | | | |

*Document évolutif : toute modification postérieure à la signature fait l'objet d'un avenant versionné.*
