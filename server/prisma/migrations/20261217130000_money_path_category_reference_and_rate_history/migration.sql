-- Money path conformance, slice T-0 (REVIEW-FINDINGS F-02a to F-02d, F-18).
-- BLUEPRINT D8, decided by Michael on 17 December 2026.
--
-- Three things change together, because they are one defect: an offering's
-- category stops being free text and becomes a reference; the bucket rate stops
-- being a column that a PATCH overwrites and becomes dated history; and a
-- revision gains the category and the cash/transfer marker it needs before its
-- delta can be rated at all.
--
-- ORDER MATTERS. The rates are copied into their new home BEFORE the old column
-- is dropped, so no church loses a rate it had set.

-- CreateEnum
CREATE TYPE "ReceivedAs" AS ENUM ('CASH', 'TRANSFER');

-- The composite key every church-owned reference hangs off.
-- CreateIndex
CREATE UNIQUE INDEX "IncomeCategory_churchId_id_key" ON "IncomeCategory"("churchId", "id");

-- CreateTable
CREATE TABLE "BucketRate" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "incomeCategoryId" TEXT NOT NULL,
    "ratePercent" DECIMAL(5,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BucketRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BucketRate_churchId_incomeCategoryId_effectiveFrom_idx" ON "BucketRate"("churchId", "incomeCategoryId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "BucketRate_churchId_idx" ON "BucketRate"("churchId");

-- CreateIndex
CREATE UNIQUE INDEX "BucketRate_churchId_incomeCategoryId_effectiveFrom_key" ON "BucketRate"("churchId", "incomeCategoryId", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "BucketRate" ADD CONSTRAINT "BucketRate_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "Church"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BucketRate" ADD CONSTRAINT "BucketRate_churchId_incomeCategoryId_fkey" FOREIGN KEY ("churchId", "incomeCategoryId") REFERENCES "IncomeCategory"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "BucketRate" ADD CONSTRAINT "BucketRate_churchId_createdById_fkey" FOREIGN KEY ("churchId", "createdById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Carry every rate that exists into its first history row.
--
-- `effectiveFrom` is the epoch, not the category's `createdAt`, and that is
-- deliberate: the column being replaced had no date at all and applied to every
-- offering whatever its service date, including services dated before the
-- category row was written. Dating these from the beginning preserves exactly
-- what the old column did. The next rate a Treasurer sets gets a real date and
-- leaves this row untouched, which is the whole point of the table.
--
-- `createdById` is null: nobody alive set these; they are the column's history.
INSERT INTO "BucketRate" ("id", "churchId", "incomeCategoryId", "ratePercent", "effectiveFrom", "createdById", "createdAt")
SELECT
    'seedrate_' || "id",
    "churchId",
    "id",
    "bucketRatePercent",
    TIMESTAMP '1970-01-01 00:00:00',
    NULL,
    CURRENT_TIMESTAMP
FROM "IncomeCategory"
WHERE "bucketRatePercent" IS NOT NULL;

-- AlterTable
ALTER TABLE "IncomeCategory" DROP COLUMN "bucketRatePercent";

-- An offering line and a revision both become references. Neither table can
-- carry a row through this change: there is no honest way to guess which
-- category "Tithes" meant, and guessing is the defect being fixed. Adding a
-- NOT NULL column with no default to a non-empty table fails here rather than
-- silently filling anything in, which is the behaviour we want.

-- DropIndex
DROP INDEX "OfferingCategory_offeringId_name_key";

-- AlterTable
ALTER TABLE "OfferingCategory" DROP COLUMN "name",
ADD COLUMN     "incomeCategoryId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "OfferingRevision" DROP COLUMN "categoryName",
ADD COLUMN     "incomeCategoryId" TEXT NOT NULL,
ADD COLUMN     "receivedAs" "ReceivedAs" NOT NULL;

-- CreateIndex
CREATE INDEX "OfferingCategory_churchId_incomeCategoryId_idx" ON "OfferingCategory"("churchId", "incomeCategoryId");

-- CreateIndex
CREATE UNIQUE INDEX "OfferingCategory_offeringId_incomeCategoryId_key" ON "OfferingCategory"("offeringId", "incomeCategoryId");

-- CreateIndex
CREATE INDEX "OfferingRevision_churchId_incomeCategoryId_idx" ON "OfferingRevision"("churchId", "incomeCategoryId");

-- AddForeignKey
ALTER TABLE "OfferingCategory" ADD CONSTRAINT "OfferingCategory_churchId_incomeCategoryId_fkey" FOREIGN KEY ("churchId", "incomeCategoryId") REFERENCES "IncomeCategory"("churchId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "OfferingRevision" ADD CONSTRAINT "OfferingRevision_churchId_incomeCategoryId_fkey" FOREIGN KEY ("churchId", "incomeCategoryId") REFERENCES "IncomeCategory"("churchId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;
