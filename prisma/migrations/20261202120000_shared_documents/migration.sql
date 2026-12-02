-- Shared documents of a mentor and their student (owner 2026-12-02, D119–D126):
-- a document belongs to one student by cabinet id, and lists the mentors it is
-- attached to. Two new, empty tables — no data moves.
-- CreateTable
CREATE TABLE "SharedDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "studentCabinetId" INTEGER NOT NULL,
    "createdByCabinetId" INTEGER NOT NULL,
    "state" BLOB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SharedDocumentMentor" (
    "documentId" TEXT NOT NULL,
    "mentorCabinetId" INTEGER NOT NULL,
    "attachedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("documentId", "mentorCabinetId"),
    CONSTRAINT "SharedDocumentMentor_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "SharedDocument" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SharedDocument_studentCabinetId_idx" ON "SharedDocument"("studentCabinetId");

-- CreateIndex
CREATE INDEX "SharedDocumentMentor_mentorCabinetId_idx" ON "SharedDocumentMentor"("mentorCabinetId");

