-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('SERUM');

-- CreateTable
CREATE TABLE "characters" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "characters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "serums" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "serums_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "item_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "source" TEXT NOT NULL,
    "acquired_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loadouts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "character_id" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "loadouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loadout_slots" (
    "id" UUID NOT NULL,
    "loadout_id" UUID NOT NULL,
    "slot_index" INTEGER NOT NULL,
    "serum_id" TEXT NOT NULL,

    CONSTRAINT "loadout_slots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_user_id_item_type_item_id_key" ON "inventory_items"("user_id", "item_type", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "loadouts_user_id_character_id_key" ON "loadouts"("user_id", "character_id");

-- CreateIndex
CREATE UNIQUE INDEX "loadout_slots_loadout_id_slot_index_key" ON "loadout_slots"("loadout_id", "slot_index");

-- CreateIndex
CREATE UNIQUE INDEX "loadout_slots_loadout_id_serum_id_key" ON "loadout_slots"("loadout_id", "serum_id");

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loadouts" ADD CONSTRAINT "loadouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loadouts" ADD CONSTRAINT "loadouts_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loadout_slots" ADD CONSTRAINT "loadout_slots_loadout_id_fkey" FOREIGN KEY ("loadout_id") REFERENCES "loadouts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loadout_slots" ADD CONSTRAINT "loadout_slots_serum_id_fkey" FOREIGN KEY ("serum_id") REFERENCES "serums"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A loadout has 3 slots: 0, 1 and 2
ALTER TABLE "loadout_slots" ADD CONSTRAINT "loadout_slots_slot_index_range" CHECK ("slot_index" BETWEEN 0 AND 2);

-- An inventory row always holds at least one item
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_quantity_positive" CHECK ("quantity" > 0);

-- Catalog confirmed with the Unity dev on 2026-12-03
INSERT INTO "characters" ("id", "name") VALUES
  ('char_rx9', 'Rx9'),
  ('char_xandros', 'Xandros');

INSERT INTO "serums" ("id", "name") VALUES
  ('serum_pink', 'Pink Serum'),
  ('serum_blue', 'Blue Serum'),
  ('serum_red', 'Red Serum'),
  ('serum_green', 'Green Serum'),
  ('serum_purple', 'Purple Serum');
