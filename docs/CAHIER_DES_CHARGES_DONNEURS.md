# Cahier des charges — Volet 2 : Mobilisation des donneurs

**Vaincre la pénurie de sang par le recrutement, la fidélisation et la réactivation des donneurs**

| | |
|---|---|
| **Version** | 1.0 |
| **Date** | 9 juillet 2026 |
| **Statut** | Proposé — en attente de validation |
| **Document parent** | Cahier des charges Blood4All V2, Volet 1 (`CAHIER_DES_CHARGES.md`) |
| **Portée** | Refonte du module M7 et ajout des modules M9 à M15 |

---

## 1. Objet du document

Le Volet 1 du cahier des charges répond au problème de la **distribution** : trouver, réserver et tracer une poche de sang existante. Il reste impuissant face au problème amont : **il n'y a souvent pas de poche à trouver**. Ce Volet 2 spécifie l'extension de Blood4All en plateforme de mobilisation des donneurs, afin d'agir sur l'**approvisionnement** des banques de sang.

Les conventions du Volet 1 s'appliquent intégralement (priorisation MoSCoW, numérotation des exigences, exigences non fonctionnelles, architecture, processus qualité). Le module M7 du Volet 1 (« Espace donneur et campagnes ») est **refondu et remplacé** par le présent document.

---

## 2. Le problème : une pénurie structurelle, pas conjoncturelle

### 2.1 État des lieux

- L'OMS estime qu'il faut un taux de don de l'ordre de **10 à 20 dons pour 1 000 habitants et par an** pour couvrir les besoins transfusionnels d'un pays. La plupart des pays d'Afrique subsaharienne se situent **en dessous de 5 pour 1 000**.
- Dans la région, une part importante des dons reste **familiale ou de compensation** : on donne dans l'urgence, pour un proche, une seule fois — alors que la sécurité transfusionnelle repose sur le **don volontaire, non rémunéré et régulier** (standard OMS, dit VNRBD).
- La pénurie est chronique mais **inégale** : elle frappe par groupe sanguin (O− et B− en premier), par saison (vacances universitaires, saisons des récoltes, fêtes) et par zone géographique.

### 2.2 Pourquoi les gens ne donnent pas — et ce que l'application peut y faire

L'analyse des barrières au don dans le contexte ouest-africain fait ressortir des causes précises. Chacune appelle une réponse produit spécifique — c'est la colonne vertébrale de ce volet :

| Barrière | Réalité terrain | Réponse produit | Module |
|---|---|---|---|
| **« On ne me l'a jamais demandé »** | La 1ʳᵉ raison citée du premier don est une demande personnelle directe | Alertes ciblées par groupe et par zone, appels vérifiés partageables, parrainage | M9, M14 |
| **Peur** (aiguille, douleur, malaise) | Première barrière déclarée chez les non-donneurs | Contenu « à quoi s'attendre », témoignages, accompagnement primo-donneur | M13 |
| **Mythes et défiance** (« le sang est revendu », perte de vitalité, croyances) | Défiance documentée envers le circuit du sang | Transparence sur le parcours de la poche, boucle d'impact, contenus co-signés avec les banques et l'ANTS | M11, M13 |
| **Friction pratique** (où ? quand ? comment ?) | Points de collecte mal connus, horaires inconnus, transport | Carte des collectes, prise de rendez-vous en 3 gestes, rappels | M7 |
| **Motivation périssable** | L'intention de donner s'évapore en quelques jours si rien ne la concrétise | Conversion immédiate de l'intention en rendez-vous daté | M7 |
| **Don unique jamais renouvelé** | Le donneur de compensation ne revient presque jamais spontanément | Capture du donneur au moment du don, rappel à la réouverture d'éligibilité, boucle d'impact | M14, M7, M11 |
| **Absence de reconnaissance** | Le geste est invisible ; aucun retour, aucun statut | Carte de donneur, jalons, remerciements, communautés | M10, M12 |
| **Exclusion numérique** | Une partie des donneurs n'a pas de smartphone | Canal SMS unidirectionnel opt-in | M15 |

### 2.3 La thèse produit : fermer la boucle offre-demande

L'avantage décisif de Blood4All sur toute campagne classique (radio, affichage, journées nationales) tient en une phrase :

> **La plateforme voit la pénurie en temps réel — par groupe sanguin, par produit, par banque, par zone — et peut donc déclencher la mobilisation exactement où, quand et auprès de qui elle est utile.**

Concrètement : un stock de O− qui passe sous le seuil à Cotonou (signal du Volet 1, EF-M2-04) déclenche automatiquement une alerte aux donneurs O− consentants dans un rayon donné (M9), alimente les campagnes des banques concernées (M12) et, si un médecin cherche en vain (EF-M3-05), génère un appel vérifié partageable (M9). La donnée de la demande pilote l'activation de l'offre. Aucun autre canal ne peut cibler avec cette précision.

---

## 3. Objectifs et indicateurs de succès

En complément des objectifs O1–O6 du Volet 1 :

| # | Objectif | Indicateur (KPI) | Cible (12 mois après lancement du volet) |
|---|---|---|---|
| O7 | Recruter de nouveaux donneurs | Donneurs inscrits ayant réalisé un 1ᵉʳ don | ≥ 1 000 primo-donneurs via la plateforme |
| O8 | Fidéliser | Taux de retour des primo-donneurs sous 12 mois | ≥ 35 % (référence terrain habituelle : ~20–30 %) |
| O9 | Convertir le don de compensation | Donneurs de compensation invités qui créent un compte / qui re-donnent volontairement sous 12 mois | ≥ 30 % / ≥ 10 % |
| O10 | Réactiver | Donneurs inactifs (> 18 mois) redevenus actifs après relance | ≥ 15 % des relancés |
| O11 | Résorber les tensions | Délai médian pour combler une alerte de tension (retour au-dessus du seuil) | < 7 jours |
| O12 | Structurer l'offre | Couverture de stock ≥ 7 jours pour tous les groupes dans les banques pilotes | 90 % du temps |
| O13 | Qualité de la sollicitation | Taux de désabonnement aux alertes / taux de no-show aux RDV | < 5 % / < 20 % |

Chaque KPI est mesurable dans la plateforme elle-même (module M8 du Volet 1 étendu en conséquence).

---

## 4. Cadre stratégique : le cycle de vie du donneur

Comme la réservation du Volet 1, le donneur est modélisé par une **machine à états** qui structure toutes les fonctionnalités du volet. Chaque transition a ses mécanismes applicatifs dédiés :

```
  PROSPECT ──inscription──► INSCRIT ──1er don──► PRIMO-DONNEUR
     ▲                         │                      │
     │(campagnes, parrainage,  │(RDV, alerte,         │(rappel éligibilité,
     │ appels partagés M9/M14) │ campagne)            │ boucle d'impact M11)
     │                         ▼                      ▼
 grand public            [ne concrétise pas    DONNEUR RÉGULIER
                          → relance douce]     (≥ 2 dons / 12 mois)
                                                      │
                              ┌───────────────────────┼──────────────┐
                              ▼                       ▼              ▼
                       AJOURNÉ TEMPORAIRE       INACTIF (>18 mois)  AJOURNÉ DÉFINITIF
                       (date de retour,         (parcours de        (sollicitations don
                        parcours de retour)      réactivation M9)    stoppées ; rôle
                              │                       │              d'ambassadeur proposé)
                              └───────► retour ◄──────┘
```

Principes directeurs :

- **Chaque état a un traitement distinct** : on ne parle pas à un primo-donneur comme à un inactif ; l'ajourné temporaire est choyé (c'est le profil le plus à risque de perte définitive) ; l'ajourné définitif n'est plus jamais sollicité pour donner, mais peut devenir ambassadeur.
- **La fenêtre d'éligibilité pilote tout** : la date du prochain don possible (dernier don + délai réglementaire, §8.1) est la donnée centrale du profil ; rappels, alertes et défis la respectent strictement.
- **La plateforme mesure l'entonnoir** : taux de conversion à chaque transition, visibles dans le reporting (M8).

---

## 5. Leviers comportementaux et principes de conception

Les fonctionnalités de ce volet ne sont pas un catalogue de gadgets : chacune applique un levier documenté des sciences comportementales appliquées au don du sang.

| Levier | Fondement | Traduction produit |
|---|---|---|
| **La demande personnelle** | La raison n° 1 du premier don : quelqu'un me l'a demandé, à moi | Alertes nominatives ciblées (groupe + zone), appels vérifiés relayables par les proches, parrainage |
| **Le bon moment, sans friction** | Une intention non concrétisée sous quelques jours est perdue | Tout appel au don débouche en ≤ 3 gestes sur un rendez-vous daté et localisé |
| **La réciprocité et l'impact** | Savoir que son don a servi est le facteur de re-don le plus puissant | Boucle d'impact : « une poche issue de votre don a été délivrée » (M11) |
| **L'identité de donneur** | Le meilleur prédicteur du don répété est de se percevoir comme donneur | Carte de donneur numérique, historique, jalons, niveaux sobres (M10) |
| **La preuve sociale** | On donne là où ses pairs donnent | Compteurs collectifs, défis inter-communautés, mur des donneurs en opt-in (M12) |
| **L'engagement daté** | Un engagement planifié et rappelé est nettement plus tenu | Le RDV vaut promesse ; rappels J-2 et J0 ; reprogrammation en 1 geste plutôt qu'abandon |
| **La réduction de la peur** | Première barrière déclarée des non-donneurs | Parcours primo-donneur : « à quoi s'attendre », durée réelle, témoignages locaux (M13) |
| **La reconnaissance symbolique** | Efficace si sincère et non marchande ; conforme au VNRBD | Remerciement de la banque, certificats de jalons, statut — jamais d'argent ni d'avantage matériel significatif |

**Anti-principes** (ce que le produit s'interdit) : culpabilisation, compteurs anxiogènes de « vies perdues », pression sociale nominative non consentie, récompenses conditionnées au résultat du prélèvement, dark patterns de notification. Ces interdits sont des exigences (§7, ENF-ETH).

---

## 6. Cadre éthique et réglementaire

Le don de sang est un acte médical encadré ; la gamification y a des limites strictes. Ces exigences priment sur toute considération d'engagement :

| Réf. | Exigence |
|---|---|
| ENF-ETH-01 | Conformité au principe OMS du **don volontaire non rémunéré** : aucune récompense financière ou matérielle significative, dans l'application ou par des partenaires, en échange d'un don |
| ENF-ETH-02 | La reconnaissance récompense **la démarche** (se présenter à la collecte), jamais le résultat du prélèvement : un donneur ajourné reçoit la même reconnaissance de démarche — pour n'inciter personne à mentir au questionnaire médical |
| ENF-ETH-03 | L'application **verrouille les fréquences légales** : aucun rendez-vous ni comptage de défi avant la date d'éligibilité ; les mécanismes de jeu ne peuvent jamais pousser au sur-don |
| ENF-ETH-04 | **Plafond de sollicitation** : au plus 2 alertes de tension par donneur et par mois (paramétrable), heures de silence (21 h – 7 h), désabonnement granulaire en un geste depuis chaque notification |
| ENF-ETH-05 | Groupe sanguin, géolocalisation et historique de don sont des **données sensibles** : consentement explicite et distinct pour (a) le ciblage des alertes et (b) toute visibilité communautaire ; jamais de groupe sanguin visible publiquement |
| ENF-ETH-06 | Apparition dans les espaces communautaires (murs, défis, classements d'équipes) exclusivement en **opt-in**, pseudonyme possible, retrait à tout moment |
| ENF-ETH-07 | Ton éditorial positif et factuel ; l'auto-test d'éligibilité est **traité localement sur l'appareil** — seule la date estimée d'éligibilité est éventuellement stockée, jamais les réponses au questionnaire |
| ENF-ETH-08 | L'éligibilité définitive relève **exclusivement** de l'entretien pré-don de la banque ; l'application le rappelle à chaque étape et ne pose aucun diagnostic |
| ENF-ETH-09 | Le circuit du don reste **institutionnel** : la plateforme ne met jamais en relation directe un donneur et un patient/une famille (prévention du don rémunéré clandestin) ; tout appel au don dirige vers une banque ou une collecte agréée |
| ENF-ETH-10 | Les contenus de sensibilisation (M13) sont validés par le référent médical du projet et, pour les campagnes nationales, co-signés avec les autorités compétentes (ANTS) |

---

## 7. Exigences fonctionnelles

### Module M7 (refondu) — Profil donneur et parcours de don

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M7-01 | Profil donneur : groupe sanguin (déclaratif, puis **confirmé par la banque** au premier don), commune, préférences d'alerte, consentements (ENF-ETH-05) | M |
| EF-M7-02 | **Carte de donneur numérique** avec QR d'identification : à la collecte, l'agent scanne la carte pour enregistrer le don en quelques secondes (voir EF-M7-06) | M |
| EF-M7-03 | Fenêtre d'éligibilité : l'écran d'accueil donneur affiche en premier « vous pouvez donner / prochain don possible le JJ/MM » ; notification automatique à la réouverture de la fenêtre | M |
| EF-M7-04 | **Carte interactive des lieux de don** : le donneur voit d'un coup d'œil les banques de sang et collectes ponctuelles **proches de sa position** (géolocalisation opt-in, utilisée à la demande, jamais suivie en arrière-plan) ; repères différenciés banque permanente / collecte mobile, avec état d'ouverture visible sur la carte | M |
| EF-M7-04b | Fiche de lieu depuis la carte : horaires, contact, affluence indicative, distance et **itinéraire** (ouvert dans l'application de navigation du téléphone) ; filtre « ouvert maintenant » ; mode liste triée par distance, équivalent pour les usages sans géolocalisation | M |
| EF-M7-05 | **Prise de rendez-vous en ≤ 3 gestes** depuis toute alerte, campagne ou fiche de banque ; rappels J-2 et jour J ; reprogrammation et annulation en un geste | M |
| EF-M7-06 | Côté banque : écran « enregistrer un don » (scan de la carte donneur ou saisie du téléphone) capturant date, type de don, et issue (prélevé / ajourné temporaire avec date de retour / ajourné définitif) — pierre angulaire de tout le volet | M |
| EF-M7-07 | Carnet de don : historique, volume cumulé, prochaine éligibilité, badges (M10) ; reprise de l'historique déclaratif antérieur à l'application | S |
| EF-M7-08 | Auto-test d'éligibilité informatif, traité localement (ENF-ETH-07), concluant sur une action : « prenez rendez-vous » ou « revenez vers le JJ/MM, nous vous le rappellerons » | S |
| EF-M7-09 | Parcours primo-donneur : première visite guidée (« à quoi s'attendre », durée, conseils avant/après), suivi post-don à J+1 (remerciement + conseils) | S |
| EF-M7-10 | Parcours ajourné temporaire : explication dédramatisée, date de retour enregistrée, rappel automatique à échéance — l'ajourné est traité comme un donneur en pause, pas comme un refusé | S |

### Module M9 — Moteur d'alertes de tension

Le cœur de la thèse produit : la pénurie détectée déclenche la mobilisation ciblée.

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M9-01 | Déclenchement **automatique** d'une alerte de tension quand le stock disponible d'un groupe passe sous le seuil d'une banque (lien EF-M2-04) ou d'une zone (agrégat multi-banques) ; déclenchement manuel possible par la banque ou l'admin | M |
| EF-M9-02 | Ciblage : donneurs consentants du groupe compatible, dans un rayon paramétrable, **actuellement éligibles** en priorité ; les donneurs proches de leur date d'éligibilité reçoivent l'information en différé (« vous pourrez aider dès le JJ/MM ») | M |
| EF-M9-03 | Respect strict des plafonds anti-fatigue (ENF-ETH-04) ; arbitrage automatique si plusieurs alertes simultanées (la plus critique gagne) | M |
| EF-M9-04 | Chaque alerte débouche sur l'action : lieux où donner présentés **sur la carte et en liste, triés par proximité** avec prise de RDV immédiate (EF-M7-05) ; l'alerte affiche un **objectif collectif** (« 25 poches recherchées ») et sa progression | M |
| EF-M9-05 | **Appel vérifié partageable** : lorsqu'une recherche médecin échoue (EF-M3-05) ou qu'une tension est déclarée, génération d'un message relayable (WhatsApp, SMS, réseaux sociaux) portant un lien vérifiable Blood4All — sans aucune donnée patient, dirigeant vers les banques agréées (ENF-ETH-09), avec date d'expiration | S |
| EF-M9-06 | Clôture et retour : quand la tension est résorbée, les donneurs ayant agi reçoivent le résultat collectif (« objectif atteint, merci ») — renforcement de l'efficacité perçue | S |
| EF-M9-07 | Campagne de **réactivation** automatique : les donneurs inactifs (> 18 mois) reçoivent une relance douce et espacée, distincte des alertes urgentes | S |
| EF-M9-08 | Tableau de bord des tensions pour l'admin et les banques : alertes actives, taux de réponse, poches collectées attribuables | S |

### Module M10 — Reconnaissance et gamification éthique

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M10-01 | Jalons de reconnaissance : 1ᵉʳ don, 3ᵉ, 5ᵉ, 10ᵉ… matérialisés par des badges sobres et un certificat partageable ; le badge « démarche » est attribué même en cas d'ajournement (ENF-ETH-02) | S |
| EF-M10-02 | Niveaux de donneur (ex. Bronze / Argent / Or) fondés sur la **régularité dans la durée**, pas sur le volume à court terme (ENF-ETH-03) | S |
| EF-M10-03 | Remerciements des banques : après chaque don, message de remerciement personnalisable par la banque ; possibilité de remerciement exceptionnel lors d'une tension résorbée | S |
| EF-M10-04 | Partage social volontaire : « J'ai donné aujourd'hui » — carte visuelle générée, sans donnée sensible, avec lien d'inscription (alimente M14) | S |
| EF-M10-05 | Aucun classement individuel public ; les comparaisons ne portent que sur des **équipes/communautés** en opt-in (M12) | M (garde-fou) |

### Module M11 — Boucle d'impact et transparence

Fonctionnalité différenciante : Blood4All gère les deux bouts de la chaîne (don → stock → réservation → retrait) et peut donc dire au donneur que son geste a servi — ce qu'aucune campagne classique ne peut faire.

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M11-01 | Rattachement optionnel d'un lot de stock au(x) don(s) dont il est issu, au moment de l'enregistrement du lot par la banque (EF-M2-01 étendu) | S |
| EF-M11-02 | Lorsqu'une poche issue d'un don rattaché est **retirée** (réservation `RETIRÉE`, Volet 1 §6.3), le donneur reçoit une notification d'impact : « Une poche issue de votre don du 12 mars a été délivrée à un patient d'un hôpital de Cotonou » — strictement anonymisée (jamais de nom, de service précis ni de pathologie), avec un léger différé | S |
| EF-M11-03 | À défaut de rattachement fin, message d'impact générique à la qualification de la poche : « votre don est validé et prêt à sauver une vie » — chaque donneur reçoit toujours au moins un retour | S |
| EF-M11-04 | Chronologie d'impact dans le carnet de don : dons → poches produites → délivrances (agrégées) | C |
| EF-M11-05 | Page de transparence « le parcours de votre don » : étapes réelles (prélèvement, qualification, conservation, délivrance), et réponse frontale à la défiance (« le sang est-il vendu ? » — explication des coûts de traitement), co-validée (ENF-ETH-10) | S |

### Module M12 — Communautés, campagnes et ambassadeurs

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M12-01 | Communautés de donneurs : entreprises, universités, communautés religieuses, associations — création modérée (admin), adhésion libre en opt-in (ENF-ETH-06) | S |
| EF-M12-02 | Campagnes de collecte (reprise du Volet 1) enrichies : objectif chiffré, compteur collectif en temps réel, inscription à un créneau, rattachement possible à une communauté | S |
| EF-M12-03 | **Défis inter-communautés** : sur une période donnée, les communautés cumulent les dons de leurs membres (comptage banque, dans le respect des fréquences légales) ; classement d'équipes uniquement | C |
| EF-M12-04 | Rôle **ambassadeur** : membres volontaires (y compris ajournés définitifs) disposant d'outils de relais — liens de parrainage, supports partageables, mini-tableau de bord de leur communauté | C |
| EF-M12-05 | Les banques peuvent solliciter une communauté partenaire lors d'une tension (canal dédié, hors quota individuel car adressé à la communauté) | C |

### Module M13 — Éducation et confiance

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M13-01 | Bibliothèque de contenus courts : conditions d'éligibilité, déroulement d'un don, mythes et réalités, bénéfices du contrôle de santé gratuit associé au don — format texte + visuel, rédigé pour une lecture rapide | S |
| EF-M13-02 | Témoignages locaux (donneurs, receveurs, soignants) en texte/photo, recueillis avec consentement écrit | C |
| EF-M13-03 | FAQ contextuelle : chaque écran clé (RDV, ajournement, alerte) renvoie aux contenus pertinents | S |
| EF-M13-04 | Contenus administrables sans mise à jour de l'application (back-office admin, EF-M8-04 étendu) | S |

### Module M14 — Conversion des donneurs de compensation et parrainage

Le gisement le plus rentable : ces personnes **ont déjà donné une fois** — la barrière de la peur est tombée.

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M14-01 | À l'enregistrement d'un don de compensation (EF-M7-06, type « compensation »), envoi d'une invitation SMS au donneur : remerciement + lien de création de compte pré-rempli | M |
| EF-M14-02 | Parcours de conversion dédié : au premier contact, message spécifique (« vous avez déjà sauvé une vie ; en 2 dons par an, vous pouvez le faire durablement ») puis intégration au cycle de vie standard (§4) | S |
| EF-M14-03 | Parrainage : tout donneur peut inviter des proches par lien personnel ; le tableau de bord du parrain affiche les inscriptions et premiers dons générés (badges de reconnaissance, jamais de récompense matérielle — ENF-ETH-01) | S |
| EF-M14-04 | Mesure du canal d'acquisition de chaque donneur (compensation convertie, parrainage, alerte, campagne, organique) pour piloter la stratégie (KPI O7–O9) | M |

### Module M15 — Canal SMS donneurs (inclusion)

| Réf. | Exigence | Priorité |
|---|---|---|
| EF-M15-01 | Profil donneur « léger » créable par une banque lors d'une collecte : téléphone, groupe, commune, consentement recueilli sur place — sans smartphone ni application | S |
| EF-M15-02 | Ces donneurs reçoivent par SMS : alertes de tension de leur groupe/zone (mêmes plafonds ENF-ETH-04), rappel de réouverture d'éligibilité, remerciements | S |
| EF-M15-03 | Désinscription par SMS (mot-clé STOP) et à la demande auprès de toute banque | M (si M15 activé) |
| EF-M15-04 | Passerelle de migration : un donneur SMS qui installe l'application récupère son historique par vérification du numéro | C |

---

## 8. Règles métier additionnelles

### 8.1 Fenêtres d'éligibilité (référentiel paramétrable)

| Type de don | Délai minimal avant le don suivant | Plafond annuel |
|---|---|---|
| Sang total | 8 semaines | 4/an (femme), 6/an (homme) |
| Plasma (aphérèse) | 2 semaines | selon référentiel national |
| Plaquettes (aphérèse) | 4 semaines | selon référentiel national |

La date de prochaine éligibilité = date du dernier don enregistré + délai du type de don. Un ajournement temporaire la remplace par la date fixée par la banque. Ces valeurs constituent un référentiel administrable (EF-M8-04), aligné sur les normes nationales.

### 8.2 Règles de sollicitation

- Un donneur **non éligible** ne reçoit jamais d'appel à donner immédiatement — au mieux une information différée (EF-M9-02).
- Quota individuel : 2 alertes de tension/mois (défaut), 1 relance de réactivation/trimestre, heures de silence 21 h – 7 h. Les rappels de RDV pris et les notifications d'impact ne comptent pas dans le quota.
- Un `AJOURNÉ_DÉFINITIF` sort définitivement de toutes les listes de sollicitation au don (proposition unique du rôle d'ambassadeur).

### 8.3 Règles anti-abus

- Seule une **banque** peut enregistrer un don (jamais d'auto-déclaration comptant pour les badges, défis ou KPI).
- Les défis (M12) comptent les dons enregistrés par les banques, bornés par les fréquences légales : tricher exigerait de tromper l'entretien médical — que la conception n'incite jamais à faire (ENF-ETH-02).
- Les liens de parrainage et appels partageables portent une signature et une expiration ; un lien expiré affiche une page d'information générique.

---

## 9. Impacts sur l'architecture et le modèle de données

L'architecture du Volet 1 (§8) absorbe le volet sans refonte. Ajouts :

- **Moteur de règles de sollicitation** (backend) : file de décision centralisée qui applique éligibilité, consentements, quotas et arbitrages avant tout envoi — aucune notification donneur n'est émise en dehors de ce moteur.
- **Jobs planifiés supplémentaires** : détection de tension (agrégats de stock), réouvertures d'éligibilité, relances de réactivation, clôtures d'alertes.
- **Passerelle SMS** bidirectionnelle a minima pour le mot-clé STOP (M15).

Entités nouvelles ou étendues :

| Entité | Attributs clés | Relations |
|---|---|---|
| `DonorProfile` (étendu) | groupe confirmé par banque, commune, état du cycle de vie (§4), date de prochaine éligibilité, canal (app/SMS), consentements datés, canal d'acquisition | → User (nullable pour donneur SMS) |
| `Donation` | donneur, banque, date, type (volontaire/compensation), issue (prélevé/ajourné temp./ajourné déf.), date de retour si ajourné | → DonorProfile, → BloodBank, → StockLot (opt.) |
| `Appointment` | donneur, banque ou campagne, créneau, statut (prévu/honoré/manqué/reprogrammé), origine (alerte/campagne/spontané) | → DonorProfile |
| `TensionAlert` | zone/banque, groupe, produit, objectif en poches, progression, statut (active/résorbée/expirée) | → BloodBank(s) |
| `SolicitationLog` | donneur, type, date — support du quota ENF-ETH-04 | → DonorProfile |
| `Badge` / `DonorBadge` | référentiel de jalons ; attributions datées | → DonorProfile |
| `Community` / `CommunityMember` / `Challenge` | type, opt-in, objectifs et compteurs | → DonorProfile, → Campaign |
| `Referral` | parrain, filleul, statut (invité/inscrit/1ᵉʳ don) | → DonorProfile |
| `ImpactEvent` | don, poche, type (qualifiée/délivrée), notifié_le | → Donation, → StockLot |
| `ContentArticle` | catégorie, corps, statut de validation (ENF-ETH-10) | — |

Extension du journal d'audit (EF-M5-01) à l'enregistrement des dons, aux envois d'alertes et aux modifications de consentement.

---

## 10. API additionnelles (grandes lignes)

| Ressource | Endpoints principaux |
|---|---|
| Donneur | `GET /donors/me` · `GET /donors/me/eligibility` · `PATCH /donors/me/consents` · `GET /donors/me/impact` |
| Rendez-vous | `GET /donation-sites` · `POST /appointments` · `PATCH /appointments/{id}` (reprogrammer/annuler) |
| Dons (côté banque) | `POST /banks/{id}/donations` (scan carte ou téléphone) · `GET /banks/{id}/donations` |
| Tensions | `POST /tension-alerts` (banque/admin ; auto via jobs) · `GET /tension-alerts/active` · `POST /tension-alerts/{id}/respond` (prise de RDV rattachée) |
| Communautés | `GET/POST /communities` · `POST /communities/{id}/join` · `GET /challenges/{id}` |
| Parrainage | `POST /referrals` · `GET /referrals/me` · `GET /r/{code}` (page publique d'atterrissage) |
| Contenus | `GET /content?category=` |
| Reporting | `GET /admin/donor-funnel` · `GET /admin/tension-alerts/stats` |

---

## 11. Écrans et parcours

**Donneur (accueil repensé)** : statut d'éligibilité en tête (« Vous pouvez donner » / compte à rebours) → bouton unique « Prendre rendez-vous » → alertes de tension actives me concernant → **carte des lieux de don proches** (onglet dédié de la navigation principale, repères banques/collectes, itinéraire) → carnet de don et impact → communautés.

**Réponse à une alerte (parcours critique, ≤ 3 gestes)** : notification → écran alerte (objectif collectif, lieux, créneaux) → confirmation de RDV. Aucune saisie de formulaire.

**Banque — collecte** : écran « Enregistrer un don » optimisé pour le débit (scan carte → confirmation type/issue en 2 taps) ; création de profil léger SMS sur place ; suivi de campagne avec compteur.

**Primo-donneur** : atterrissage parrainage/appel partagé → « à quoi s'attendre » → inscription → RDV → J+1 remerciement → J+56 rappel d'éligibilité.

Les maquettes de ces parcours s'ajoutent au livrable L2 du Volet 1.

---

## 12. Impact sur le planning

Le volet s'insère dans le phasage du Volet 1 en trois lots incrémentaux, pour ne pas retarder le MVP distribution :

| Lot | Contenu | Insertion | Charge indicative |
|---|---|---|---|
| **D1 — Socle donneur** | M7 refondu (profil, éligibilité, carte donneur, RDV, enregistrement des dons côté banque), EF-M14-01/04 (capture compensation + canaux d'acquisition) | Phase P2 (MVP), en parallèle des modules distribution | +3 semaines sur P2 |
| **D2 — Mobilisation** | M9 (alertes de tension, quotas), M10 (reconnaissance), M13 (contenus), M14 complet (parrainage) | Phase P4 | +4 semaines sur P4 |
| **D3 — Amplification** | M11 (boucle d'impact), M12 (communautés, défis, ambassadeurs), M15 (SMS), prévision de couverture de stock | Phase P5 (nouvelle), post-lancement | 6–8 semaines |

Le lot D1 est volontairement dans le MVP : **l'enregistrement des dons dès le premier jour** constitue l'actif de données (historique, éligibilité, canaux) sans lequel D2 et D3 ne peuvent fonctionner. Total projet révisé : **9 à 10 mois** jusqu'à la fin de D2, D3 en amélioration continue.

Le pilote (P3) intègre un volet donneur : au moins **une campagne de collecte outillée** et une alerte de tension réelle, pour mesurer O7, O11 et O13 avant généralisation.

---

## 13. Risques spécifiques et mitigation

| Risque | Prob. | Impact | Mitigation |
|---|---|---|---|
| Fatigue de sollicitation → désabonnements massifs | Moyenne | Élevé | Quotas stricts (ENF-ETH-04), moteur de sollicitation centralisé, mesure du taux de désabonnement (O13) avec seuil d'alerte produit |
| Gamification perçue comme déplacée (sujet grave) | Moyenne | Moyen | Sobriété graphique, reconnaissance plutôt que jeu, tests utilisateurs dédiés, validation du référent médical |
| Incitation involontaire à mentir au questionnaire pour « performer » | Faible | Critique | ENF-ETH-02/03 (récompense de la démarche, verrouillage des fréquences), aucun avantage matériel |
| Boucle d'impact décevante (rattachement don→lot peu pratiqué par les banques) | Élevée | Moyen | Message d'impact générique garanti (EF-M11-03), rattachement conçu en 1 geste dans le flux existant, bénéfice démontré aux banques (fidélisation de « leurs » donneurs) |
| Appels partagés détournés (faux appels, arnaques au don payant) | Moyenne | Élevé | Appels signés et expirants, page de vérification publique, circuit exclusivement institutionnel (ENF-ETH-09), signalement in-app |
| Faible enregistrement des dons par les agents (surcharge) | Élevée | Critique | Parcours ≤ 5 s par don (scan), bénéfice immédiat pour la banque (fichier donneurs qualifié), indicateur de complétude suivi pendant le pilote |
| Coût SMS récurrent | Moyenne | Moyen | SMS réservés aux événements critiques et au canal M15, push prioritaire, suivi budgétaire mensuel |

---

## 14. Glossaire additionnel

| Terme | Définition |
|---|---|
| **VNRBD** | Voluntary Non-Remunerated Blood Donation — don de sang volontaire et non rémunéré, standard promu par l'OMS |
| **Don de compensation** | Don effectué par l'entourage d'un patient pour « remplacer » les poches utilisées ; majoritaire dans la région, rarement renouvelé |
| **Primo-donneur** | Personne réalisant son premier don |
| **Donneur régulier** | Donneur ayant réalisé au moins deux dons sur les 12 derniers mois |
| **Ajournement** | Report (temporaire) ou exclusion (définitive) du don décidé par la banque lors de l'entretien pré-don |
| **Fenêtre d'éligibilité** | Période durant laquelle un donneur peut légalement redonner |
| **Tension** | Situation où le stock disponible d'un groupe passe sous le seuil de sécurité d'une banque ou d'une zone |
| **Boucle d'impact** | Retour d'information au donneur sur l'utilisation effective de son don |

---

## Validation

| Rôle | Nom | Date | Signature |
|---|---|---|---|
| Commanditaire / Product Owner | | | |
| Référent médical (transfusion) | | | |
| Représentant banque de sang pilote | | | |
| Référent protection des données | | | |

*Ce volet complète le Volet 1 sans le modifier, à l'exception du module M7 qu'il refond. En cas de contradiction, les exigences éthiques (§6) priment.*
