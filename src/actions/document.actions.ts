"use server";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/db";
import { getTranslations } from "@/i18n/server";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { canDeleteDocument, documentRole, myStudents, studentMentors } from "@/skillklan/documents/access";
import { TRASH_DAYS } from "@/skillklan/documents/list";
import { documentHub } from "@/skillklan/documents/server";
import { currentViewer, openDocument } from "@/skillklan/documents/session";
import { TITLE_MAX, parseKind, type DocumentKind } from "@/skillklan/documents/protocol";

// Shared documents (owner 2026-12-02, D119–D129). A document belongs to one
// student and is attached to ALL of the student's current mentors — the
// backend's «mentors of a student», asked now (D123, D126):
//   · a mentor starts one for a student of their own list (stage 1);
//   · a student starts their own (D120, stage 1b); a student without a mentor
//     too — then only they see it (owner 2026-12-02: «Створюємо, бачить лише він»),
//     and a mentor named later gets it when the admin attaches it (D125).
// The backend not answering means no document (fail closed). A participant may
// rename it.

type Result<T = undefined> =
  | (T extends undefined ? { success: true } : { success: true; data: T })
  | { success: false; message: string };

function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const title = raw.replace(/\s+/g, " ").trim();
  return title.length >= 1 && title.length <= TITLE_MAX ? title : null;
}

// `kind` — «Текст» or «Схема BPMN» (D154); none — a text.
export async function createDocument(studentId: unknown, rawTitle: unknown, rawKind?: unknown): Promise<Result<{ id: string }>> {
  const t = await getTranslations("documents");
  if (await isFeatureOff("documents")) return { success: false, message: t("errors.unavailable") };
  const viewer = await currentViewer();
  if (!viewer) return { success: false, message: t("errors.signedOut") };
  const title = cleanTitle(rawTitle);
  if (!title) return { success: false, message: t("errors.invalidTitle", { max: TITLE_MAX }) };
  const kind = parseKind(rawKind);
  if (!kind) return { success: false, message: t("errors.invalidKind") };
  if (!Number.isSafeInteger(studentId) || (studentId as number) <= 0) {
    return { success: false, message: t("errors.notYourStudent") };
  }
  const students = await myStudents(viewer.cabinetId);
  if (!students) return { success: false, message: t("errors.listFailed") };
  if (!students.some((s) => s.userId === studentId)) return { success: false, message: t("errors.notYourStudent") };
  const mentors = await studentMentors(viewer.cabinetId, studentId as number);
  if (!mentors) return { success: false, message: t("errors.listFailed") };
  // The creator is the student's mentor by the list above; kept even if the two
  // answers disagree for a moment.
  const attach = new Set([viewer.cabinetId, ...mentors.map((m) => m.mentorId)]);
  return save(t, title, kind, studentId as number, viewer.cabinetId, attach);
}

// A student starts their own document (D120); attached to their mentors, if any.
export async function createOwnDocument(rawTitle: unknown, rawKind?: unknown): Promise<Result<{ id: string }>> {
  const t = await getTranslations("documents");
  if (await isFeatureOff("documents")) return { success: false, message: t("errors.unavailable") };
  const viewer = await currentViewer();
  if (!viewer) return { success: false, message: t("errors.signedOut") };
  const title = cleanTitle(rawTitle);
  if (!title) return { success: false, message: t("errors.invalidTitle", { max: TITLE_MAX }) };
  const kind = parseKind(rawKind);
  if (!kind) return { success: false, message: t("errors.invalidKind") };
  const mentors = await studentMentors(viewer.cabinetId, viewer.cabinetId);
  if (!mentors) return { success: false, message: t("errors.mentorsFailed") };
  const attach = new Set(mentors.map((m) => m.mentorId).filter((id) => id !== viewer.cabinetId));
  return save(t, title, kind, viewer.cabinetId, viewer.cabinetId, attach);
}

async function save(
  t: Awaited<ReturnType<typeof getTranslations<"documents">>>,
  title: string,
  kind: DocumentKind,
  studentCabinetId: number,
  createdByCabinetId: number,
  mentors: Set<number>,
): Promise<Result<{ id: string }>> {
  try {
    const doc = await prisma.sharedDocument.create({
      data: {
        title,
        kind,
        studentCabinetId,
        createdByCabinetId,
        mentors: { create: [...mentors].map((mentorCabinetId) => ({ mentorCabinetId })) },
      },
      select: { id: true },
    });
    revalidatePath("/dashboard/documents");
    return { success: true, data: { id: doc.id } };
  } catch {
    return { success: false, message: t("errors.saveFailed") };
  }
}

export async function renameDocument(id: unknown, rawTitle: unknown): Promise<Result> {
  const t = await getTranslations("documents");
  const title = cleanTitle(rawTitle);
  if (!title) return { success: false, message: t("errors.invalidTitle", { max: TITLE_MAX }) };
  const opened = await openDocument(id, { fresh: true });
  if (!opened.ok) {
    if (await isFeatureOff("documents")) return { success: false, message: t("errors.unavailable") };
    return { success: false, message: t(opened.status === 401 ? "errors.signedOut" : "errors.notFound") };
  }
  try {
    await prisma.sharedDocument.update({ where: { id: id as string }, data: { title } });
  } catch {
    return { success: false, message: t("errors.saveFailed") };
  }
  revalidatePath("/dashboard/documents");
  revalidatePath(`/dashboard/documents/${id as string}`);
  return { success: true };
}

// «Видалити» (D160–D162): only whoever created the document, while they still have
// it; a homework's document only while it was never handed in — «Є робота». It
// goes to «Кошик» (D161): gone from every list, opens for nobody, those who have it
// open are dropped; a homework's document leaves its homework, which is empty again.
export async function deleteDocument(id: unknown): Promise<Result> {
  const t = await getTranslations("documents");
  const opened = await openDocument(id, { fresh: true });
  if (!opened.ok) {
    if (await isFeatureOff("documents")) return { success: false, message: t("errors.unavailable") };
    return { success: false, message: t(opened.status === 401 ? "errors.signedOut" : "errors.notFound") };
  }
  const row = await prisma.sharedDocument.findUniqueOrThrow({
    where: { id: id as string },
    select: { createdByCabinetId: true, planItemId: true },
  });
  if (row.createdByCabinetId !== opened.viewer.cabinetId) return { success: false, message: t("trash.errors.notCreator") };
  if (!(await canDeleteDocument(id as string, opened.viewer.cabinetId))) return { success: false, message: t("trash.errors.handedIn") };
  try {
    await prisma.sharedDocument.update({
      where: { id: id as string },
      data: {
        deletedAt: new Date(),
        deletedByCabinetId: opened.viewer.cabinetId,
        trashedFromPlanItemId: row.planItemId,
        planItemId: null,
      },
    });
  } catch {
    return { success: false, message: t("errors.saveFailed") };
  }
  await documentHub.drop(id as string);
  revalidatePath("/dashboard/documents");
  revalidatePath("/dashboard/plan");
  return { success: true };
}

// «Відновити» from «Кошик» (D161): its creator, within TRASH_DAYS, while the
// student is still theirs (the same access as opening it). A homework's document
// goes back on its homework if that is still empty; otherwise it stays a plain one.
export async function restoreDocument(id: unknown): Promise<Result> {
  const t = await getTranslations("documents");
  if (await isFeatureOff("documents")) return { success: false, message: t("errors.unavailable") };
  const viewer = await currentViewer();
  if (!viewer) return { success: false, message: t("errors.signedOut") };
  if (typeof id !== "string" || id.length === 0 || id.length > 64) return { success: false, message: t("errors.notFound") };
  const row = await prisma.sharedDocument.findFirst({
    where: { id, deletedAt: { not: null, gte: new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000) } },
    select: {
      id: true,
      studentCabinetId: true,
      createdByCabinetId: true,
      trashedFromPlanItemId: true,
      mentors: { select: { mentorCabinetId: true } },
    },
  });
  if (!row || row.createdByCabinetId !== viewer.cabinetId) return { success: false, message: t("errors.notFound") };
  const role = await documentRole(viewer.cabinetId, {
    id: row.id,
    studentCabinetId: row.studentCabinetId,
    mentors: row.mentors.map((m) => m.mentorCabinetId),
  });
  if (!role) return { success: false, message: t("errors.notFound") };
  const homework = row.trashedFromPlanItemId
    ? await prisma.planItem.findFirst({
        where: { id: row.trashedFromPlanItemId, kind: "homework", document: null },
        select: { id: true },
      })
    : null;
  try {
    await prisma.sharedDocument.update({
      where: { id },
      data: { deletedAt: null, deletedByCabinetId: null, trashedFromPlanItemId: null, planItemId: homework?.id ?? null },
    });
  } catch {
    return { success: false, message: t("errors.saveFailed") };
  }
  revalidatePath("/dashboard/documents");
  revalidatePath("/dashboard/plan");
  return { success: true };
}
