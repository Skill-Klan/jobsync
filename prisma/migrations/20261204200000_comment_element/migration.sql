-- Comments on a BPMN schema's elements (D163–D166, 2026-12-04): a thread on a schema
-- keeps the BPMN id of its element. A new, empty column: every existing comment stays as
-- it is (a text's, about no element). No other data moves.
-- AlterTable
ALTER TABLE "SharedDocumentComment" ADD COLUMN "elementId" TEXT;
