-- Churches created from the platform owner's "Add a church" form (O2).
--
-- Hand-written rather than generated. `migrate dev` wants to reset the dev
-- database over unrelated drift, and `migrate diff --from-schema-datasource`
-- emits a drop-and-recreate of every composite foreign key in the schema,
-- which is a far larger and far riskier statement than the change being made.
-- This file contains only the change.

-- A fourth church status. Added BEFORE 'ACTIVE' so the enum reads in lifecycle
-- order. This migration only adds the label; nothing here writes it, which is
-- what keeps `ALTER TYPE ... ADD VALUE` legal inside Prisma's transaction.
ALTER TYPE "ChurchStatus" ADD VALUE 'ONBOARDING' BEFORE 'ACTIVE';

CREATE TYPE "OnboardingStepId" AS ENUM (
  'NUMBER_CONNECTED',
  'MESSAGES_APPROVED',
  'PAYMENT_CARD',
  'TEST_MESSAGE',
  'SECRETARY_LOGIN'
);

CREATE TYPE "OnboardingStepState" AS ENUM ('TODO', 'NOW', 'BLOCKED', 'DONE');

-- Every added column is nullable. The churches already in this table were
-- provisioned by hand before the form existed and have no answer to any of
-- these; a NOT NULL backfilled with '' would record a blank as though somebody
-- had given one. `aiHelpEnabled` is the exception and defaults false, because
-- "not agreed to" is the true answer for a church that was never asked.
ALTER TABLE "Church"
  ADD COLUMN "shortName"               TEXT,
  ADD COLUMN "cityState"               TEXT,
  ADD COLUMN "sundayServices"          TEXT,
  ADD COLUMN "whatsappNumber"          TEXT,
  ADD COLUMN "whatsappDisplayName"     TEXT,
  ADD COLUMN "metaAdminName"           TEXT,
  ADD COLUMN "metaAdminEmail"          TEXT,
  ADD COLUMN "metaAdminPhone"          TEXT,
  ADD COLUMN "secretaryName"           TEXT,
  ADD COLUMN "secretaryWhatsappNumber" TEXT,
  ADD COLUMN "aiHelpEnabled"           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "onboardingStartedAt"     TIMESTAMP(3),
  ADD COLUMN "liveSince"               TIMESTAMP(3);

CREATE TABLE "ChurchOnboardingStep" (
  "id"           TEXT NOT NULL,
  "churchId"     TEXT NOT NULL,
  "step"         "OnboardingStepId" NOT NULL,
  "state"        "OnboardingStepState" NOT NULL DEFAULT 'TODO',
  "blockedSince" TIMESTAMP(3),
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ChurchOnboardingStep_pkey" PRIMARY KEY ("id")
);

-- A church has each step exactly once.
CREATE UNIQUE INDEX "ChurchOnboardingStep_churchId_step_key"
  ON "ChurchOnboardingStep"("churchId", "step");

CREATE INDEX "ChurchOnboardingStep_churchId_idx"
  ON "ChurchOnboardingStep"("churchId");

-- Cascades with its church, like every other row that is only about that
-- church. Nothing financial or audited hangs off this table, so there is
-- nothing here that a church's deletion must be prevented from taking.
ALTER TABLE "ChurchOnboardingStep"
  ADD CONSTRAINT "ChurchOnboardingStep_churchId_fkey"
  FOREIGN KEY ("churchId") REFERENCES "Church"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
