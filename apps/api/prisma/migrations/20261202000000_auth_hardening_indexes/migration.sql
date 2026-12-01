CREATE INDEX IF NOT EXISTS "sessions_expiresAt_idx" ON "sessions"("expiresAt");
CREATE INDEX IF NOT EXISTS "verifications_identifier_idx" ON "verifications"("identifier");
CREATE INDEX IF NOT EXISTS "verifications_expiresAt_idx" ON "verifications"("expiresAt");
DROP INDEX IF EXISTS "two_factors_secret_idx";
ALTER TABLE "two_factors" ALTER COLUMN "verified" SET DEFAULT false;
