-- Resume builder R2 (owner 2026-12-09): each resume keeps its own PDF look
-- (template and appearance) instead of the browser's localStorage. One nullable
-- column; no existing row changes.
-- AlterTable
ALTER TABLE "Resume" ADD COLUMN "exportSettings" TEXT;
