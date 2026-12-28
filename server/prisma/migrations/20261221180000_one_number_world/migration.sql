-- DEC-28, decided 21 December 2026: every church sends from the one Church
-- Operations number. The per-church number is not coming back.
--
-- This drops what only existed to serve one. It is the second half of a change
-- the previous migration made this morning, which is why the columns being
-- dropped here are one commit old: the "Add a church" form of 4 December
-- collected them, the design of 17 December stopped, and the two readings sat
-- in the plan unresolved until now.

-- The church's own WhatsApp number, and the display name Meta had to approve
-- for it. With no church number there is nothing for either to describe.
ALTER TABLE "Church"
  DROP COLUMN "whatsappNumber",
  DROP COLUMN "whatsappDisplayName";

-- The Meta admin contact. Their whole job was approving the church's own
-- number, once, on Meta's website.
ALTER TABLE "Church"
  DROP COLUMN "metaAdminName",
  DROP COLUMN "metaAdminEmail",
  DROP COLUMN "metaAdminPhone";

-- The five-step tracker. Four of its five steps were per-church-number steps:
-- connect the number, get Meta's approvals, add a payment card on Meta, send a
-- test message from the church's number. DEC-26 said this on 18 December; this
-- is the statement that acts on it.
DROP TABLE "ChurchOnboardingStep";

DROP TYPE "OnboardingStepState";
DROP TYPE "OnboardingStepId";

-- "ONBOARDING" stays on "ChurchStatus". Postgres cannot drop one value of an
-- enum without rewriting the type, and it is still the state a created church
-- is in: nothing sends a Secretary her login yet, so a church created today has
-- nobody who can sign in. Whether it should instead be live from creation is
-- open (DEC-28) and is not settled by this migration.
