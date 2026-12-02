"use server";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/db";
import { getTranslations } from "@/i18n/server";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { myStudents } from "@/skillklan/documents/access";
import { currentViewer, openDocument } from "@/skillklan/documents/session";
import { TITLE_MAX } from "@/skillklan/documents/protocol";

// Shared documents (owner 2026-12-02, D119–D126), stage 1: a mentor starts a
// document for one of their students — the backend's list, asked now — and is
// attached to it (D123). A participant may rename it. Students starting their
// own documents come with the backend's «mentors of a student» (owner 2026-12-02:
// «Спершу створює ментор»).

type Result<T = undefined> =
  | (T extends undefined ? { success: true } : { success: true; data: T })
  | { success: false; message: string };

function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const title = raw.replace(/\s+/g, " ").trim();
  return title.length >= 1 && title.length <= TITLE_MAX ? title : null;
}

export async function createDocument(studentId: unknown, rawTitle: unknown): Promise<Result<{ id: string }>> {
  const t = await getTranslations("documents");
  if (await isFeatureOff("documents")) return { success: false, message: t("errors.unavailable") };
  const viewer = await currentViewer();
  if (!viewer) return { success: false, message: t("errors.signedOut") };
  const title = cleanTitle(rawTitle);
  if (!title) return { success: false, message: t("errors.invalidTitle", { max: TITLE_MAX }) };
  if (!Number.isSafeInteger(studentId) || (studentId as number) <= 0) {
    return { success: false, message: t("errors.notYourStudent") };
  }
  const students = await myStudents(viewer.cabinetId);
  if (!students) return { success: false, message: t("errors.listFailed") };
  if (!students.some((s) => s.userId === studentId)) return { success: false, message: t("errors.notYourStudent") };
  try {
    const doc = await prisma.sharedDocument.create({
      data: {
        title,
        studentCabinetId: studentId as number,
        createdByCabinetId: viewer.cabinetId,
        mentors: { create: { mentorCabinetId: viewer.cabinetId } },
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
