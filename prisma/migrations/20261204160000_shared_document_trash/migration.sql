-- «Кошик» for shared documents (D160–D162, 2026-12-04): a deleted document keeps its row for
-- 30 days with the time and who deleted it, and — a homework's — which homework it left. New,
-- empty columns: every existing document stays as it is, not deleted. No other data moves.
-- AlterTable
ALTER TABLE "SharedDocument" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "SharedDocument" ADD COLUMN "deletedByCabinetId" INTEGER;
ALTER TABLE "SharedDocument" ADD COLUMN "trashedFromPlanItemId" TEXT;
