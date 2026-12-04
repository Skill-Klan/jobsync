import "server-only";
import prisma from "@/lib/db";
import { getViewerMentor, listStudentMentors, type Mentor, type MentorStudent } from "@/skillklan/cabinetApi";
import { recheckCabinetAccess } from "@/skillklan/accessRecheck";
import { loadEntryStudents, sharedAnswer } from "@/skillklan/mentorPlans";
import { parseKind, type DocumentKind } from "./protocol";

// Who may open a shared document (owner 2026-12-02, D120–D126; stage 1):
//   · the student it belongs to — while the backend still lets them in;
//   · a mentor attached to it — while the backend still counts the student as
//     theirs (D123). A mentor who stopped being theirs is out at once, and a new
//     mentor sees older documents only once the admin attaches them (D125).
// Nobody else: not another student, not another mentor, not the admin in this
// stage (their view-only access — D121 — comes with its own log).
//
// Every answer is the backend's, asked for the signed-in person and shared for
// 30 s (ACCESS_SHARE_MS); nothing about mentors or students is stored here
// beyond which mentors a document is attached to. Fail closed: no answer — no.

export type DocumentRole = "student" | "mentor";

export type DocumentRow = { id: string; studentCabinetId: number; mentors: number[] };

// A mentor's own students, as the backend lists them for that mentor (the
// mentor's id is their cabinetUserId — docs/contracts/study-plans-mentors.md).
// `null` — the list could not be loaded.
export function myStudents(viewer: number): Promise<MentorStudent[] | null> {
  return loadEntryStudents(viewer, { kind: "mentor", mentorId: viewer });
}

// The student's current mentors, asked as `viewer` (the student themself or one
// of their mentors): who a new document is attached to (D120, D126). `[]` — no
// mentor; `null` — could not be loaded.
export function studentMentors(viewer: number, studentId: number): Promise<Mentor[] | null> {
  return sharedAnswer(`${viewer}:student-mentors:${studentId}`, () => listStudentMentors(viewer, studentId));
}

// Is the viewer a mentor at all — the same shared answer the plans page uses.
export async function isMentor(viewer: number): Promise<boolean> {
  const answer = await sharedAnswer(`${viewer}:me`, () => getViewerMentor(viewer));
  return answer?.mentor != null;
}

export async function documentRole(viewer: number, doc: DocumentRow): Promise<DocumentRole | null> {
  if (viewer === doc.studentCabinetId) {
    const access = await recheckCabinetAccess(viewer);
    return access.allowed ? "student" : null;
  }
  if (!doc.mentors.includes(viewer)) return null;
  const students = await myStudents(viewer);
  return students?.some((s) => s.userId === doc.studentCabinetId) ? "mentor" : null;
}

// Whether the viewer may delete this document (D160, D162): they created it, and a
// homework's document was never handed in. The access itself is checked by the caller.
export async function canDeleteDocument(id: string, viewer: number): Promise<boolean> {
  const row = await prisma.sharedDocument.findFirst({
    where: { id, deletedAt: null },
    select: { createdByCabinetId: true, planItemId: true, _count: { select: { submissions: true } } },
  });
  return !!row && row.createdByCabinetId === viewer && !(row.planItemId && row._count.submissions > 0);
}

export async function findDocument(id: unknown): Promise<(DocumentRow & { title: string; kind: DocumentKind }) | null> {
  if (typeof id !== "string" || id.length === 0 || id.length > 64) return null;
  // A document in «Кошик» opens for nobody (D161).
  const row = await prisma.sharedDocument.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, title: true, kind: true, studentCabinetId: true, mentors: { select: { mentorCabinetId: true } } },
  });
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    // A kind this version does not know is opened as a text — never as a schema.
    kind: parseKind(row.kind) ?? "text",
    studentCabinetId: row.studentCabinetId,
    mentors: row.mentors.map((m) => m.mentorCabinetId),
  };
}
