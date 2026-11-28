-- AlterEnum
ALTER TYPE "KeywordSource" ADD VALUE 'GOOGLE_SEARCH';

-- AlterTable
ALTER TABLE "Location" ADD COLUMN     "bookingUrl" TEXT,
ADD COLUMN     "mapsUri" TEXT,
ADD COLUMN     "metricsSyncedAt" TIMESTAMP(3),
ADD COLUMN     "newReviewUri" TEXT,
ADD COLUMN     "openStatus" TEXT,
ADD COLUMN     "placeId" TEXT,
ADD COLUMN     "regularHours" JSONB,
ADD COLUMN     "specialHours" JSONB;

-- AlterTable
ALTER TABLE "PostTarget" ADD COLUMN     "ctaUrl" TEXT;

-- CreateTable
CREATE TABLE "LocationDailyMetric" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "LocationDailyMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SearchKeywordMonthly" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "impressions" INTEGER,
    "threshold" INTEGER,

    CONSTRAINT "SearchKeywordMonthly_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackedLink" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "locationId" TEXT,
    "postId" TEXT,
    "slug" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "destinationKind" TEXT NOT NULL,
    "destinationUrl" TEXT NOT NULL,
    "campaign" TEXT,
    "addUtm" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackedLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkClick" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "country" TEXT,
    "region" TEXT,
    "city" TEXT,
    "device" TEXT NOT NULL,
    "os" TEXT,
    "browser" TEXT,
    "referrer" TEXT,
    "isBot" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "LinkClick_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LocationDailyMetric_locationId_date_idx" ON "LocationDailyMetric"("locationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "LocationDailyMetric_locationId_date_metric_key" ON "LocationDailyMetric"("locationId", "date", "metric");

-- CreateIndex
CREATE INDEX "SearchKeywordMonthly_locationId_month_idx" ON "SearchKeywordMonthly"("locationId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "SearchKeywordMonthly_locationId_month_keyword_key" ON "SearchKeywordMonthly"("locationId", "month", "keyword");

-- CreateIndex
CREATE UNIQUE INDEX "TrackedLink_slug_key" ON "TrackedLink"("slug");

-- CreateIndex
CREATE INDEX "TrackedLink_workspaceId_createdAt_idx" ON "TrackedLink"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "LinkClick_linkId_at_idx" ON "LinkClick"("linkId", "at");

-- AddForeignKey
ALTER TABLE "LocationDailyMetric" ADD CONSTRAINT "LocationDailyMetric_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchKeywordMonthly" ADD CONSTRAINT "SearchKeywordMonthly_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackedLink" ADD CONSTRAINT "TrackedLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackedLink" ADD CONSTRAINT "TrackedLink_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkClick" ADD CONSTRAINT "LinkClick_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "TrackedLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
