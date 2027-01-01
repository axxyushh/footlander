-- AlterTable
ALTER TABLE "Achievement" ADD COLUMN     "label" TEXT;

-- CreateTable
CREATE TABLE "ClubProfile" (
    "teamId" INTEGER NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "pageTitle" TEXT NOT NULL,
    "pageUrl" TEXT NOT NULL,
    "fullName" TEXT,
    "nickname" TEXT,
    "founded" TEXT,
    "dissolved" TEXT,
    "ground" TEXT,
    "capacity" TEXT,
    "owner" TEXT,
    "president" TEXT,
    "coach" TEXT,
    "website" TEXT,
    "about" TEXT,
    "history" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubProfile_pkey" PRIMARY KEY ("teamId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClubProfile_pageTitle_key" ON "ClubProfile"("pageTitle");

-- AddForeignKey
ALTER TABLE "ClubProfile" ADD CONSTRAINT "ClubProfile_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
