-- CreateEnum
CREATE TYPE "DonationType" AS ENUM ('VOLUNTARY', 'REPLACEMENT');

-- CreateEnum
CREATE TYPE "DonationOutcome" AS ENUM ('COLLECTED', 'DEFERRED_TEMP', 'DEFERRED_PERM');

-- CreateEnum
CREATE TYPE "DonationKind" AS ENUM ('WHOLE_BLOOD', 'PLASMA', 'PLATELETS');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'HONORED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DonorState" AS ENUM ('REGISTERED', 'FIRST_TIME', 'REGULAR', 'PAUSED', 'INACTIVE', 'PERM_DEFERRED');

-- CreateEnum
CREATE TYPE "AcquisitionChannel" AS ENUM ('ORGANIC', 'REPLACEMENT_CONVERT', 'REFERRAL', 'ALERT', 'CAMPAIGN', 'SMS_IMPORT');

-- AlterTable
ALTER TABLE "DonorProfile" ADD COLUMN     "acquisition" "AcquisitionChannel" NOT NULL DEFAULT 'ORGANIC',
ADD COLUMN     "deferredUntil" TIMESTAMP(3),
ADD COLUMN     "nextEligibleAt" TIMESTAMP(3),
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "sex" TEXT,
ADD COLUMN     "state" "DonorState" NOT NULL DEFAULT 'REGISTERED';

-- CreateTable
CREATE TABLE "Donation" (
    "id" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "bankId" TEXT NOT NULL,
    "type" "DonationType" NOT NULL,
    "outcome" "DonationOutcome" NOT NULL,
    "kind" "DonationKind" NOT NULL DEFAULT 'WHOLE_BLOOD',
    "donatedAt" TIMESTAMP(3) NOT NULL,
    "returnDate" TIMESTAMP(3),
    "appointmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Donation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "bankId" TEXT,
    "slotAt" TIMESTAMP(3) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "origin" TEXT NOT NULL,
    "remindedJ2" BOOLEAN NOT NULL DEFAULT false,
    "remindedJ0" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EligibilityConfig" (
    "kind" "DonationKind" NOT NULL,
    "label" TEXT NOT NULL,
    "minIntervalDays" INTEGER NOT NULL,
    "maxPerYearFemale" INTEGER NOT NULL,
    "maxPerYearMale" INTEGER NOT NULL,

    CONSTRAINT "EligibilityConfig_pkey" PRIMARY KEY ("kind")
);

-- CreateTable
CREATE TABLE "SolicitationLog" (
    "id" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SolicitationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Donation_donorId_kind_donatedAt_idx" ON "Donation"("donorId", "kind", "donatedAt");

-- CreateIndex
CREATE INDEX "Donation_bankId_donatedAt_idx" ON "Donation"("bankId", "donatedAt");

-- CreateIndex
CREATE INDEX "Appointment_donorId_status_idx" ON "Appointment"("donorId", "status");

-- CreateIndex
CREATE INDEX "Appointment_status_slotAt_idx" ON "Appointment"("status", "slotAt");

-- CreateIndex
CREATE INDEX "SolicitationLog_donorId_kind_sentAt_idx" ON "SolicitationLog"("donorId", "kind", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "DonorProfile_phone_key" ON "DonorProfile"("phone");

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "DonorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "BloodBank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "DonorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "BloodBank"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Référentiel d'éligibilité (Volet 2 §8.1) — présent dans tous les environnements.
-- WHOLE_BLOOD : valeurs prescrites par le CdC. PLASMA/PLATELETS : intervalles prescrits,
-- plafonds annuels provisoires en attente du référentiel national (administrable, EF-M8-04).
INSERT INTO "EligibilityConfig" ("kind", "label", "minIntervalDays", "maxPerYearFemale", "maxPerYearMale") VALUES
  ('WHOLE_BLOOD', 'Don de sang total', 56, 4, 6),
  ('PLASMA', 'Don de plasma (aphérèse)', 14, 24, 24),
  ('PLATELETS', 'Don de plaquettes (aphérèse)', 28, 12, 12);
