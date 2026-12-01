<div align="center">

# 🩸 Blood4All — V2

**Trouver une poche de sang compatible en quelques secondes, pas en quelques heures.**

Plateforme de recherche, de réservation et de traçabilité des produits sanguins pour les hôpitaux et banques de sang du Bénin.

[![Backend CI](https://github.com/devdoud/blood4all_new_version/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/devdoud/blood4all_new_version/actions/workflows/backend-ci.yml)

![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![Flutter](https://img.shields.io/badge/Flutter-02569B?style=for-the-badge&logo=flutter&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostGIS-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)

</div>

---

## 🎯 Le problème

Dans beaucoup d'hôpitaux d'Afrique de l'Ouest, trouver du sang compatible pour un patient reste un processus manuel : le médecin appelle les banques de sang une par une, les stocks sont tenus sur papier ou dans des tableurs, et rien ne relie la prescription au retrait effectif de la poche. En urgence, chaque minute compte.

## 💡 La solution

Blood4All donne aux médecins une **vue consolidée des stocks** de toutes les banques de sang, leur permet de **réserver** une poche, et assure la **traçabilité** jusqu'au retrait grâce à un QR code signé.

Cette V2 est une refonte complète du [prototype de 2023](https://github.com/devdoud/blood4all_backend), avec un cahier des charges, une architecture sécurisée et des tests automatisés.

## ✨ Fonctionnalités

| Module | Ce qu'il fait |
|---|---|
| 🔎 **Recherche** | Recherche multi-banques par groupe sanguin, produit et proximité géographique (PostGIS) |
| 📦 **Stocks** | Gestion des stocks, alertes de seuil critique et de péremption |
| 🗓️ **Réservations** | Réservation persistée, décrément du stock, QR code **signé** vérifié au retrait |
| 🧑‍🤝‍🧑 **Donneurs** | Mobilisation des donneurs, rendez-vous, sollicitations ciblées en cas de tension |
| 🔔 **Notifications** | Alertes e-mail et notifications de tension sur les stocks |
| 🛡️ **Administration & audit** | Rôles, journal d'audit des actions sensibles |

## 🏗️ Architecture

```
blood4all_new_version/
├── backend/   → API NestJS (Prisma, PostgreSQL + PostGIS, Redis)
├── mobile/    → Application Flutter (Riverpod, go_router, Dio)
└── docs/      → Cahier des charges, décisions, plan et suivi d'implémentation
```

## 🚀 Démarrage rapide

**Prérequis :** Docker, Node.js 20+, Flutter 3.x

```bash
# 1. Lancer l'infrastructure (PostgreSQL + PostGIS, Redis, Mailpit)
docker-compose up -d

# 2. Lancer l'API
cd backend
npm install
cp .env.example .env
npx prisma migrate dev
npm run start:dev        # http://localhost:3000 — Swagger sur /api/docs

# 3. Lancer l'application mobile
cd ../mobile
flutter pub get
flutter run
```

Plus de détails dans [`backend/README.md`](backend/README.md) et [`mobile/README.md`](mobile/README.md).

## 📚 Documentation

- [Cahier des charges](docs/CAHIER_DES_CHARGES.md)
- [Volet mobilisation des donneurs](docs/CAHIER_DES_CHARGES_DONNEURS.md)
- [Décisions techniques](docs/DECISIONS.md)
- [Plan d'implémentation](docs/PLAN_IMPLEMENTATION.md) · [Suivi](docs/SUIVI_IMPLEMENTATION.md)

---

<div align="center">

Réalisé par **[Wadoud Adeyemi BOURAIMA](https://github.com/devdoud)**

</div>
