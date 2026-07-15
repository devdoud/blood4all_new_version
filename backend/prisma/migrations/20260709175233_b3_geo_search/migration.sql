-- Extension PostGIS (requêtes géospatiales, plan §5.3)
CREATE EXTENSION IF NOT EXISTS postgis;

-- Colonne géographique GÉNÉRÉE depuis longitude/latitude + index spatial GIST
ALTER TABLE "BloodBank" ADD COLUMN "geog" geography(Point, 4326)
  GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography) STORED;
CREATE INDEX "bloodbank_geog_idx" ON "BloodBank" USING GIST ("geog");

-- CreateTable
CREATE TABLE "SearchWatch" (
    "id" TEXT NOT NULL,
    "doctorProfileId" TEXT NOT NULL,
    "product" "ProductType" NOT NULL,
    "bloodGroup" "BloodGroup" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "radiusKm" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchWatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchWatch_product_bloodGroup_expiresAt_idx" ON "SearchWatch"("product", "bloodGroup", "expiresAt");

-- AddForeignKey
ALTER TABLE "SearchWatch" ADD CONSTRAINT "SearchWatch_doctorProfileId_fkey" FOREIGN KEY ("doctorProfileId") REFERENCES "DoctorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
