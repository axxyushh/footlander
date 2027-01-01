-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Player" ADD COLUMN "photoPage" TEXT;
ALTER TABLE "WatchlistItem" ADD COLUMN "emailUpdates" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "EmailMessage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "sendBefore" TIMESTAMP(3),
    "nextTryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    CONSTRAINT "EmailMessage_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "PlayerFantasySeason" (
    "playerId" INTEGER NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "startYear" INTEGER NOT NULL,
    "position" "PositionGroup" NOT NULL,
    "points" INTEGER NOT NULL,
    "matches" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "goals" INTEGER NOT NULL,
    "assists" INTEGER NOT NULL,
    "cleanSheets" INTEGER NOT NULL,
    "bestPoints" INTEGER NOT NULL,
    "history" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlayerFantasySeason_pkey" PRIMARY KEY ("playerId", "seasonId")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailMessage_userId_dedupeKey_key" ON "EmailMessage"("userId", "dedupeKey");
CREATE INDEX "EmailMessage_status_nextTryAt_idx" ON "EmailMessage"("status", "nextTryAt");
CREATE INDEX "PlayerFantasySeason_seasonId_points_idx" ON "PlayerFantasySeason"("seasonId", "points" DESC);

-- AddForeignKey
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlayerFantasySeason" ADD CONSTRAINT "PlayerFantasySeason_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlayerFantasySeason" ADD CONSTRAINT "PlayerFantasySeason_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
