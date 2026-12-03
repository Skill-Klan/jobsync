"use server";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/db";
import { getTranslations } from "@/i18n/server";
import { getCurrentUser } from "@/utils/user.utils";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { myStudents, studentMentors } from "@/skillklan/documents/access";
import { openDocument } from "@/skillklan/documents/session";
import { TITLE_MAX } from "@/skillklan/documents/protocol";
import { parseEntry, resolveStudent, viewerCabinetId } from "@/skillklan/mentorPlans";
import { DOC_SELECT, homeworkView, latestSubmission } from "@/skillklan/plans/homework";
import type { HomeworkView } from "@/skillklan/plans/tree";
import { documentHub } from "@/skillklan/documents/server";
import { workKey } from "@/skillklan/documents/workKey";

// A homework of the study plan and its shared document (owner 2026-12-03, D141–D148):
//   · the student starts the document under a homework of their own plan — only a
//     homework (D141), one per homework (D142); attached to their mentors now, as
//     a student's own document is (D126; none → only they see it, D133);
//   · «Здати завдання» — only with a mentor attached to the document (D147), not
//     while it waits or once accepted; the document stays editable (D146);
//   · the mentor attached to the document, of the student in the backend's list
//     for this viewer, marks «Прийнято» — every task of the homework is ticked
//     (D144, D145) — or «На доопрацювання» (D143); taking «Прийнято» back unticks
//     them. The admin and the QA moderator only see the tag (D148);
//   · every step is a row with who and when; the «Навчальний план» and «Документи»
//     switches off refuse everything.

type Result<T = undefined> =
  | (T extends undefined ? { success: true } : { success: true; data: T })
  | { success: false; message: string };

type T = Awaited<ReturnType<typeof getTranslations<"plans">>>;

async function switchedOff(t: T): Promise<{ success: false; message: string } | null> {
  if (await isFeatureOff("plans")) return { success: false, message: t("errors.unavailable") };
  if (await isFeatureOff("documents")) return { success: false, message: t("homework.errors.unavailable") };
  return null;
}

// A homework of the signed-in student's own plan, with its document.
async function ownHomework(itemId: unknown) {
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "signedOut" } as const;
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { cabinetUserId: true } });
  if (!me?.cabinetUserId) return { ok: false, reason: "signedOut" } as const;
  const item =
    typeof itemId === "string" && itemId !== ""
      ? await prisma.planItem.findFirst({
          where: { id: itemId, kind: "homework", plan: { userId: user.id } },
          select: { id: true, title: true, parent: { select: { title: true } }, document: { select: DOC_SELECT } },
        })
      : null;
  if (!item) return { ok: false, reason: "notHomework" } as const;
  return { ok: true, item, cabinetId: me.cabinetUserId } as const;
}

function refusal(t: T, reason: "signedOut" | "notHomework") {
  return { success: false, message: t(reason === "signedOut" ? "errors.signedOut" : "homework.errors.notHomework") } as const;
}

function homeworkTitle(homework: string, topic: string | undefined): string {
  const title = (topic ? `${homework} — ${topic}` : homework).replace(/\s+/g, " ").trim();
  return title.length <= TITLE_MAX ? title : `${title.slice(0, TITLE_MAX - 1)}…`;
}

function revalidate() {
  revalidatePath("/dashboard/plan");
  revalidatePath("/dashboard/student-plans");
  revalidatePath("/dashboard/documents");
}

// The homework's document and its tag as the student now sees them — so the plan
// can open it in place right after «Додати документ» (D149).
async function started(itemId: string): Promise<Result<{ id: string; homework: HomeworkView }>> {
  const doc = await prisma.sharedDocument.findUniqueOrThrow({ where: { planItemId: itemId }, select: DOC_SELECT });
  return { success: true, data: { id: doc.id, homework: homeworkView(doc, { as: "student" }) } };
}

export async function startHomeworkDocument(itemId: unknown): Promise<Result<{ id: string; homework: HomeworkView }>> {
  const t = await getTranslations("plans");
  const off = await switchedOff(t);
  if (off) return off;
  const own = await ownHomework(itemId);
  if (!own.ok) return refusal(t, own.reason);
  if (own.item.document) return started(own.item.id);
  const mentors = await studentMentors(own.cabinetId, own.cabinetId);
  if (!mentors) return { success: false, message: t("homework.errors.mentorsFailed") };
  const attach = [...new Set(mentors.map((m) => m.mentorId).filter((id) => id !== own.cabinetId))];
  try {
    const doc = await prisma.sharedDocument.create({
      data: {
        title: homeworkTitle(own.item.title, own.item.parent?.title),
        studentCabinetId: own.cabinetId,
        createdByCabinetId: own.cabinetId,
        planItemId: own.item.id,
        mentors: { create: attach.map((mentorCabinetId) => ({ mentorCabinetId })) },
      },
      select: { id: true, planItemId: true },
    });
    revalidate();
    return started(doc.planItemId as string);
  } catch {
    // Two clicks at once: the other one made it — one per homework (D142).
    const made = await prisma.sharedDocument.findUnique({ where: { planItemId: own.item.id }, select: { id: true } });
    return made ? started(own.item.id) : { success: false, message: t("errors.saveFailed") };
  }
}

export type InlineDocument = {
  id: string;
  title: string;
  userName: string;
  role: "student" | "mentor";
  studentName: string | null;
};

// What the editor needs to open a document right under a homework in the plan
// (D149) — the same access as the document page: its student, or an attached
// mentor who still has that student; nobody else (not the admin — D148).
export async function openHomeworkDocument(id: unknown): Promise<Result<InlineDocument>> {
  const t = await getTranslations("plans");
  if (await isFeatureOff("documents")) return { success: false, message: t("homework.errors.unavailable") };
  const opened = await openDocument(id, { fresh: true });
  if (!opened.ok) return { success: false, message: t(opened.status === 401 ? "errors.signedOut" : "errors.notFound") };
  let studentName: string | null = null;
  if (opened.role === "mentor") {
    const students = await myStudents(opened.viewer.cabinetId);
    studentName = students?.find((s) => s.userId === opened.studentCabinetId)?.name || null;
  }
  return { success: true, data: { id: id as string, title: opened.title, userName: opened.viewer.name, role: opened.role, studentName } };
}

export async function submitHomework(itemId: unknown): Promise<Result> {
  const t = await getTranslations("plans");
  const off = await switchedOff(t);
  if (off) return off;
  const own = await ownHomework(itemId);
  if (!own.ok) return refusal(t, own.reason);
  const doc = own.item.document;
  if (!doc) return { success: false, message: t("homework.errors.noDocument") };
  if (doc.mentors.length === 0) return { success: false, message: t("homework.errors.noMentor") };
  const latest = latestSubmission(doc)?.state;
  if (latest === "submitted") return { success: false, message: t("homework.errors.alreadySubmitted") };
  if (latest === "accepted") return { success: false, message: t("homework.errors.alreadyAccepted") };
  // What is handed in is what the student sees now: the hub saves typing a
  // second later, so it saves now, then the work's fingerprint is taken (D146).
  await documentHub.flush();
  const saved = await prisma.sharedDocument.findUnique({ where: { id: doc.id }, select: { state: true } });
  await prisma.planItemSubmission.create({
    data: {
      planItemId: own.item.id,
      documentId: doc.id,
      state: "submitted",
      byCabinetId: own.cabinetId,
      contentKey: workKey(saved?.state ?? null),
    },
  });
  revalidate();
  return { success: true };
}

const DECISIONS = ["accepted", "returned"] as const;

export async function reviewHomework(entry: unknown, studentId: unknown, itemId: unknown, decision: unknown): Promise<Result> {
  const t = await getTranslations("plans");
  const off = await switchedOff(t);
  if (off) return off;
  if (!DECISIONS.includes(decision as never)) return { success: false, message: t("errors.invalid") };
  const viewer = await viewerCabinetId();
  if (viewer === null) return { success: false, message: t("errors.signedOut") };
  const parsed = parseEntry(entry);
  if (!parsed) return { success: false, message: t("errors.invalid") };
  // The student must be on the backend's list for this viewer, asked now.
  const student = await resolveStudent(viewer, parsed, studentId);
  const item =
    student?.userId && typeof itemId === "string" && itemId !== ""
      ? await prisma.planItem.findFirst({
          where: { id: itemId, kind: "homework", plan: { userId: student.userId } },
          select: { id: true, document: { select: DOC_SELECT } },
        })
      : null;
  if (!item?.document) return { success: false, message: t("errors.notFound") };
  const doc = item.document;
  if (!doc.mentors.some((m) => m.mentorCabinetId === viewer)) return { success: false, message: t("homework.errors.notMentor") };
  const latest = latestSubmission(doc)?.state;
  const allowed = decision === "accepted" ? latest === "submitted" : latest === "submitted" || latest === "accepted";
  if (!allowed) return { success: false, message: t("homework.errors.notSubmitted") };
  const tasks = { parentId: item.id, kind: "homework_task" };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.planItemSubmission.create({
        data: { planItemId: item.id, documentId: doc.id, state: decision as string, byCabinetId: viewer },
      });
      if (decision === "accepted") {
        // Only a change is written: a task already ticked keeps its date.
        await tx.planItem.updateMany({ where: { ...tasks, done: false }, data: { done: true, doneAt: new Date() } });
      } else if (latest === "accepted") {
        await tx.planItem.updateMany({ where: { ...tasks, done: true }, data: { done: false, doneAt: null } });
      }
    });
  } catch (error) {
    console.error("[plans] homework review failed", error);
    return { success: false, message: t("errors.saveFailed") };
  }
  revalidate();
  return { success: true };
}
