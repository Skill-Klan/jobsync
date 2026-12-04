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
  const [own, mentor] = await Promise.all([
    prisma.sharedDocument.findMany({
      where: { studentCabinetId: viewer },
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
        where: { studentCabinetId: { in: ids }, mentors: { some: { mentorCabinetId: viewer } } },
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
