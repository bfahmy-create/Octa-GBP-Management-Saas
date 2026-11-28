-- AlterTable
ALTER TABLE "GuardianEvent" ADD COLUMN     "details" JSONB;

-- AlterTable
ALTER TABLE "Location" ADD COLUMN     "actionLinks" JSONB,
ADD COLUMN     "additionalCategoryIds" TEXT[],
ADD COLUMN     "additionalPhones" TEXT[],
ADD COLUMN     "attributes" JSONB,
ADD COLUMN     "canHaveFoodMenus" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "foodMenu" JSONB,
ADD COLUMN     "labels" TEXT[],
ADD COLUMN     "moreHours" JSONB,
ADD COLUMN     "openingDate" TEXT,
ADD COLUMN     "postalAddress" JSONB,
ADD COLUMN     "primaryCategoryId" TEXT,
ADD COLUMN     "profileSyncedAt" TIMESTAMP(3),
ADD COLUMN     "serviceArea" JSONB,
ADD COLUMN     "serviceItems" JSONB,
ADD COLUMN     "storeCode" TEXT,
ADD COLUMN     "voiceOfMerchant" JSONB;

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "autoSendConsentAt" TIMESTAMP(3),
ADD COLUMN     "googleAlerts" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "LocationMedia" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "googleName" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'PHOTO',
    "category" TEXT,
    "url" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "description" TEXT,
    "takenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LocationMedia_locationId_source_idx" ON "LocationMedia"("locationId", "source");

-- CreateIndex
CREATE UNIQUE INDEX "LocationMedia_locationId_googleName_key" ON "LocationMedia"("locationId", "googleName");

-- AddForeignKey
ALTER TABLE "LocationMedia" ADD CONSTRAINT "LocationMedia_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
