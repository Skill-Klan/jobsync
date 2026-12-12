-- Resume builder R7 (D176, D177, D179, 2026-12-10): a resume in two languages.
-- Each resume says which language it is written in ("en" for every resume made
-- before, D169), and the second-language version points to the resume it was
-- made from. Additive, no table rebuild: two columns and an index; no existing
-- row changes meaning.
-- AlterTable
ALTER TABLE "Resume" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "Resume" ADD COLUMN "translationOfId" TEXT REFERENCES "Resume" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "Resume_translationOfId_key" ON "Resume"("translationOfId");
