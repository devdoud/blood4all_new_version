-- CreateEnum
CREATE TYPE "ProductType" AS ENUM ('CGR', 'PFC', 'CP', 'ST');

-- CreateEnum
CREATE TYPE "LotStatus" AS ENUM ('AVAILABLE', 'EXPIRED', 'DEPLETED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('ENTRY', 'LOCAL_USE', 'TRANSFER', 'DESTRUCTION', 'RESERVATION_WITHDRAWAL', 'ADJUSTMENT', 'EXPIRY');

-- CreateTable
CREATE TABLE "ProductConfig" (
    "product" "ProductType" NOT NULL,
    "label" TEXT NOT NULL,
    "shelfLifeDays" INTEGER NOT NULL,

    CONSTRAINT "ProductConfig_pkey" PRIMARY KEY ("product")
);

-- CreateTable
CREATE TABLE "StockLot" (
    "id" TEXT NOT NULL,
    "bankId" TEXT NOT NULL,
    "product" "ProductType" NOT NULL,
    "bloodGroup" "BloodGroup" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "LotStatus" NOT NULL DEFAULT 'AVAILABLE',
    "donationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "type" "MovementType" NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockThreshold" (
    "id" TEXT NOT NULL,
    "bankId" TEXT NOT NULL,
    "bloodGroup" "BloodGroup" NOT NULL,
    "product" "ProductType" NOT NULL,
    "minUnits" INTEGER NOT NULL,

    CONSTRAINT "StockThreshold_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockLot_bankId_product_bloodGroup_status_expiresAt_idx" ON "StockLot"("bankId", "product", "bloodGroup", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "StockMovement_lotId_idx" ON "StockMovement"("lotId");

-- CreateIndex
CREATE UNIQUE INDEX "StockThreshold_bankId_bloodGroup_product_key" ON "StockThreshold"("bankId", "bloodGroup", "product");

-- AddForeignKey
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "BloodBank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockThreshold" ADD CONSTRAINT "StockThreshold_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "BloodBank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Référentiel produits sanguins (Volet 1 §6.1) — présent dans tous les environnements
INSERT INTO "ProductConfig" ("product", "label", "shelfLifeDays") VALUES
  ('CGR', 'Concentré de globules rouges', 42),
  ('PFC', 'Plasma frais congelé', 365),
  ('CP',  'Concentré plaquettaire', 5),
  ('ST',  'Sang total', 35);
