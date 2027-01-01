-- AlterTable
ALTER TABLE "User" ADD COLUMN     "favouriteClubId" INTEGER;

-- CreateIndex
CREATE INDEX "User_favouriteClubId_idx" ON "User"("favouriteClubId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_favouriteClubId_fkey" FOREIGN KEY ("favouriteClubId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
