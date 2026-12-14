-- AlterTable
ALTER TABLE "user_identities" ADD COLUMN     "family_name" TEXT,
ADD COLUMN     "given_name" TEXT,
ADD COLUMN     "is_private_email" BOOLEAN NOT NULL DEFAULT false;
