-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('ACTIVE', 'RESOLVED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "tensionAlertId" TEXT;

-- CreateTable
CREATE TABLE "PendingSolicitation" (
    "id" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "sendAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingSolicitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TensionAlert" (
    "id" TEXT NOT NULL,
    "bankId" TEXT NOT NULL,
    "product" "ProductType" NOT NULL,
    "bloodGroup" "BloodGroup" NOT NULL,
    "targetUnits" INTEGER NOT NULL,
    "collectedUnits" INTEGER NOT NULL DEFAULT 0,
    "radiusKm" INTEGER NOT NULL DEFAULT 25,
    "status" "AlertStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "TensionAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TensionAlertSolicitation" (
    "id" TEXT NOT NULL,
    "tensionAlertId" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TensionAlertSolicitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Badge" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "milestone" INTEGER NOT NULL,

    CONSTRAINT "Badge_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "DonorBadge" (
    "id" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "badgeCode" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DonorBadge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentArticle" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentArticle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PendingSolicitation_sendAt_sentAt_idx" ON "PendingSolicitation"("sendAt", "sentAt");

-- CreateIndex
CREATE INDEX "TensionAlert_status_expiresAt_idx" ON "TensionAlert"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TensionAlert_bankId_product_bloodGroup_status_key" ON "TensionAlert"("bankId", "product", "bloodGroup", "status");

-- CreateIndex
CREATE INDEX "TensionAlertSolicitation_donorId_sentAt_idx" ON "TensionAlertSolicitation"("donorId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "TensionAlertSolicitation_tensionAlertId_donorId_key" ON "TensionAlertSolicitation"("tensionAlertId", "donorId");

-- CreateIndex
CREATE UNIQUE INDEX "DonorBadge_donorId_badgeCode_key" ON "DonorBadge"("donorId", "badgeCode");

-- CreateIndex
CREATE INDEX "ContentArticle_category_published_idx" ON "ContentArticle"("category", "published");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_tensionAlertId_fkey" FOREIGN KEY ("tensionAlertId") REFERENCES "TensionAlert"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TensionAlert" ADD CONSTRAINT "TensionAlert_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "BloodBank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TensionAlertSolicitation" ADD CONSTRAINT "TensionAlertSolicitation_tensionAlertId_fkey" FOREIGN KEY ("tensionAlertId") REFERENCES "TensionAlert"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TensionAlertSolicitation" ADD CONSTRAINT "TensionAlertSolicitation_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "DonorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonorBadge" ADD CONSTRAINT "DonorBadge_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "DonorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonorBadge" ADD CONSTRAINT "DonorBadge_badgeCode_fkey" FOREIGN KEY ("badgeCode") REFERENCES "Badge"("code") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Référentiel de badges (EF-M10-01) — présent dans tous les environnements.
INSERT INTO "Badge" ("code", "label", "milestone") VALUES
  ('MILESTONE_1', 'Première visite', 1),
  ('MILESTONE_3', '3 visites', 3),
  ('MILESTONE_5', '5 visites', 5),
  ('MILESTONE_10', '10 visites', 10);

-- AddForeignKey (ajouté après coup : relation PendingSolicitation.donor omise à la 1re génération)
ALTER TABLE "PendingSolicitation" ADD CONSTRAINT "PendingSolicitation_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "DonorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
