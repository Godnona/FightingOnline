-- CreateEnum
CREATE TYPE "RoomSource" AS ENUM ('CUSTOM', 'INVITE', 'MATCHMAKING');

-- AlterEnum
ALTER TYPE "RoomPhase" ADD VALUE 'CONFIRMING';

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "accept_deadline" TIMESTAMPTZ(3),
ADD COLUMN     "configuration_hash" TEXT,
ADD COLUMN     "simulation_version" TEXT,
ADD COLUMN     "source" "RoomSource" NOT NULL DEFAULT 'CUSTOM';
