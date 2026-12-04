-- A shared document is a text or a BPMN schema (D154, 2026-12-04). A new column with a
-- default: every existing document is a text, as it was. No other data moves.
-- AlterTable
ALTER TABLE "SharedDocument" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'text';
