-- An operator's refresh sessions. Its own table rather than a nullable column
-- on "Session": that table's "userId" is a required reference to a church
-- "User", and widening it so one row could name either account type is how two
-- separate surfaces start leaking into each other.
--
-- Hand-written rather than generated. `prisma migrate dev` wants to reset this
-- database because the live schema has drifted from the migration history in
-- ways unrelated to this change, and `migrate diff` against the datasource
-- emits a drop-and-recreate of every composite foreign key in the schema.
-- Neither is acceptable against a database holding work, so this file contains
-- only what the model above actually adds.

-- CreateTable
CREATE TABLE "PlatformOperatorSession" (
    "id" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformOperatorSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlatformOperatorSession_refreshToken_key" ON "PlatformOperatorSession"("refreshToken");

-- CreateIndex
CREATE INDEX "PlatformOperatorSession_operatorId_idx" ON "PlatformOperatorSession"("operatorId");

-- AddForeignKey
ALTER TABLE "PlatformOperatorSession" ADD CONSTRAINT "PlatformOperatorSession_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "PlatformOperator"("id") ON DELETE CASCADE ON UPDATE CASCADE;
