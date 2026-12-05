-- AlterTable
ALTER TABLE "User" ADD COLUMN     "telegramAppChatId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_telegramAppChatId_key" ON "User"("telegramAppChatId");
