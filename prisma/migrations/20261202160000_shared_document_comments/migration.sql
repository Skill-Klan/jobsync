-- Comments on shared documents (owner 2026-12-02, D134–D137): threads on a
-- fragment of the text, with replies. A new, empty table — no data moves.
-- CreateTable
CREATE TABLE "SharedDocumentComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "threadId" TEXT,
    "authorCabinetId" INTEGER NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "deletedAt" DATETIME,
    "quote" TEXT,
    "resolvedAt" DATETIME,
    "resolvedByCabinetId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SharedDocumentComment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "SharedDocument" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SharedDocumentComment_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "SharedDocumentComment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SharedDocumentComment_documentId_createdAt_idx" ON "SharedDocumentComment"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "SharedDocumentComment_threadId_idx" ON "SharedDocumentComment"("threadId");

