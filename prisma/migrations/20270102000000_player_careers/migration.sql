-- CreateTable
CREATE TABLE "PlayerCareer" (
    "playerId" INTEGER NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "pageTitle" TEXT NOT NULL,
    "pageUrl" TEXT NOT NULL,
    "club" TEXT,
    "clubTeamId" INTEGER,
    "clubApps" INTEGER,
    "clubGoals" INTEGER,
    "caps" INTEGER,
    "capGoals" INTEGER,
    "apps" INTEGER,
    "goals" INTEGER,
    "spells" JSONB NOT NULL DEFAULT '[]',
    "asOf" DATE,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerCareer_pkey" PRIMARY KEY ("playerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlayerCareer_pageTitle_key" ON "PlayerCareer"("pageTitle");

-- CreateIndex
CREATE INDEX "PlayerCareer_goals_idx" ON "PlayerCareer"("goals" DESC);

-- AddForeignKey
ALTER TABLE "PlayerCareer" ADD CONSTRAINT "PlayerCareer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerCareer" ADD CONSTRAINT "PlayerCareer_clubTeamId_fkey" FOREIGN KEY ("clubTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
