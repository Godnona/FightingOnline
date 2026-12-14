/*
  Warnings:

  - You are about to drop the `loadout_slots` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `loadouts` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "loadout_slots" DROP CONSTRAINT "loadout_slots_loadout_id_fkey";

-- DropForeignKey
ALTER TABLE "loadout_slots" DROP CONSTRAINT "loadout_slots_serum_id_fkey";

-- DropForeignKey
ALTER TABLE "loadouts" DROP CONSTRAINT "loadouts_character_id_fkey";

-- DropForeignKey
ALTER TABLE "loadouts" DROP CONSTRAINT "loadouts_user_id_fkey";

-- DropTable
DROP TABLE "loadout_slots";

-- DropTable
DROP TABLE "loadouts";

-- CreateTable
CREATE TABLE "serum_kits" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kit" INTEGER NOT NULL,
    "serum_ids" TEXT[],
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "serum_kits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "serum_kits_user_id_kit_key" ON "serum_kits"("user_id", "kit");

-- AddForeignKey
ALTER TABLE "serum_kits" ADD CONSTRAINT "serum_kits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Kit 1 or kit 2
ALTER TABLE "serum_kits" ADD CONSTRAINT "serum_kits_kit_range" CHECK ("kit" BETWEEN 1 AND 2);

-- Up to 3 serums (cardinality of an empty array is 0)
ALTER TABLE "serum_kits" ADD CONSTRAINT "serum_kits_serum_count" CHECK (cardinality("serum_ids") <= 3);
