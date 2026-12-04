import "server-only";
import prisma from "@/lib/db";
import { isMentor, myStudents } from "./access";

// What the «Документи» page shows the signed-in person (D120–D126, stage 1):
//   · their own documents — the ones that belong to them as a student;
//   · if they are a mentor: each of their students (the backend's list) with
//     the documents of that student this mentor is attached to.
// A person can be both (a mentor who studies). Fail closed: the students' list
// that could not be loaded is said so, and no student's documents are shown.

import { parseKind, type DocumentKind } from "./protocol";

export type DocumentSummary = { id: string; title: string; kind: DocumentKind; updatedAt: Date };
export type StudentDocuments = { userId: number; name: string; documents: DocumentSummary[] };

export type DocumentsOverview = {
  own: DocumentSummary[];
  // null — not a mentor; "failed" — a mentor whose list could not be loaded.
  students: StudentDocuments[] | "failed" | null;
};

const summary = { id: true, title: true, kind: true, updatedAt: true } as const;
const asSummary = (r: { id: string; title: string; kind: string; updatedAt: Date }): DocumentSummary => ({
  id: r.id,
  title: r.title,
  kind: parseKind(r.kind) ?? "text",
  updatedAt: r.updatedAt,
});

export async function loadDocumentsOverview(viewer: number): Promise<DocumentsOverview> {
  await purgeTrash();
  const [own, mentor] = await Promise.all([
    prisma.sharedDocument.findMany({
      where: { studentCabinetId: viewer, deletedAt: null },
      select: summary,
      orderBy: { updatedAt: "desc" },
    }),
    isMentor(viewer),
  ]);
  const mine = own.map(asSummary);
  if (!mentor) return { own: mine, students: null };
  const list = await myStudents(viewer);
  if (!list) return { own: mine, students: "failed" };
  const ids = list.map((s) => s.userId);
  const rows = ids.length
    ? await prisma.sharedDocument.findMany({
        where: { studentCabinetId: { in: ids }, deletedAt: null, mentors: { some: { mentorCabinetId: viewer } } },
        select: { ...summary, studentCabinetId: true },
        orderBy: { updatedAt: "desc" },
      })
    : [];
  return {
    own: mine,
    students: list.map((s) => ({
      userId: s.userId,
      name: s.name,
      documents: rows
        .filter((r) => r.studentCabinetId === s.userId)
        .map(asSummary),
    })),
  };
}

// «Кошик» (D161): a deleted document waits this long for its creator to restore
// it, then is removed for good — with its mentors and comments.
export const TRASH_DAYS = 30;
const TRASH_MS = TRASH_DAYS * 24 * 60 * 60 * 1000;

export type TrashedDocument = { id: string; title: string; kind: DocumentKind; deletedAt: Date; goneAt: Date };

// Removes for good what has been in «Кошик» longer than TRASH_DAYS. Runs whenever
// the «Документи» page is loaded: no timer of its own to keep.
export async function purgeTrash(now = new Date()): Promise<void> {
  await prisma.sharedDocument.deleteMany({ where: { deletedAt: { lt: new Date(now.getTime() - TRASH_MS) } } });
}

// What the viewer deleted and may still restore (D160: only what they created).
export async function loadTrash(viewer: number): Promise<TrashedDocument[]> {
  const rows = await prisma.sharedDocument.findMany({
    where: { createdByCabinetId: viewer, deletedAt: { not: null, gte: new Date(Date.now() - TRASH_MS) } },
    select: { id: true, title: true, kind: true, deletedAt: true },
    orderBy: { deletedAt: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    kind: parseKind(r.kind) ?? "text",
    deletedAt: r.deletedAt!,
    goneAt: new Date(r.deletedAt!.getTime() + TRASH_MS),
  }));
}
