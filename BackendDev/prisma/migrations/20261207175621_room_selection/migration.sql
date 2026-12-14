-- CreateEnum
CREATE TYPE "RoomPhase" AS ENUM ('WAITING', 'SELECTING', 'LOCKED');

-- DropIndex
DROP INDEX "loadout_slots_loadout_id_serum_id_key";

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "name" TEXT NOT NULL DEFAULT 'Room',
ADD COLUMN     "phase" "RoomPhase" NOT NULL DEFAULT 'WAITING',
ADD COLUMN     "selection_deadline" TIMESTAMPTZ(3);
