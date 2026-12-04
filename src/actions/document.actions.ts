"use server";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/db";
import { getTranslations } from "@/i18n/server";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { myStudents, studentMentors } from "@/skillklan/documents/access";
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
