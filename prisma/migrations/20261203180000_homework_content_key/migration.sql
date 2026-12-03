-- «змінено після здачі» (D146) is an edit of the work, not a comment: a hand-in keeps the
-- fingerprint of the work handed in. A new, empty column; existing rows get NULL (an old
-- hand-in then shows no mark). No other data moves.
-- AlterTable
ALTER TABLE "PlanItemSubmission" ADD COLUMN "contentKey" TEXT;

