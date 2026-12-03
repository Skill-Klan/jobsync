-- Documents under a homework of the study plan (owner 2026-12-03, D141–D148):
--   · SharedDocument.planItemId — the homework a document is the work for; one per
--     homework (unique). Existing documents get NULL. Taking a plan back sets it to
--     NULL and keeps the document (SET NULL);
--   · PlanItemSubmission — every hand-in and review (submitted / accepted / returned),
--     new and empty.
-- SQLite cannot add a foreign key to a table in place, so SharedDocument is rebuilt the
-- way Prisma does it: every existing row is copied as it is (title, text, dates), its
-- mentors and comments stay attached to the same id. No other data moves.
-- CreateTable
CREATE TABLE "PlanItemSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "planItemId" TEXT NOT NULL,
    "documentId" TEXT,
    "state" TEXT NOT NULL,
    "byCabinetId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlanItemSubmission_planItemId_fkey" FOREIGN KEY ("planItemId") REFERENCES "PlanItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlanItemSubmission_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "SharedDocument" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SharedDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "studentCabinetId" INTEGER NOT NULL,
    "createdByCabinetId" INTEGER NOT NULL,
    "state" BLOB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "planItemId" TEXT,
    CONSTRAINT "SharedDocument_planItemId_fkey" FOREIGN KEY ("planItemId") REFERENCES "PlanItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_SharedDocument" ("createdAt", "createdByCabinetId", "id", "state", "studentCabinetId", "title", "updatedAt") SELECT "createdAt", "createdByCabinetId", "id", "state", "studentCabinetId", "title", "updatedAt" FROM "SharedDocument";
DROP TABLE "SharedDocument";
ALTER TABLE "new_SharedDocument" RENAME TO "SharedDocument";
CREATE UNIQUE INDEX "SharedDocument_planItemId_key" ON "SharedDocument"("planItemId");
CREATE INDEX "SharedDocument_studentCabinetId_idx" ON "SharedDocument"("studentCabinetId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "PlanItemSubmission_planItemId_createdAt_idx" ON "PlanItemSubmission"("planItemId", "createdAt");

