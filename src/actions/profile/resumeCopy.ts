"use server";
import prisma from "@/lib/db";
import { handleError } from "@/lib/utils";
import { buildCopyTitle, ensureUniqueTitle } from "@/lib/resumeCopyTitle";
import { requireUser, resumeCopySelect } from "./shared";
import { cloneResume } from "./resumeClone";
import { getTranslations } from "@/i18n/server";

export const getResumeCopyTitleSuggestion = async (
  resumeId: string,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();

    const source = await prisma.resume.findUnique({
      where: { id: resumeId, profile: { userId: user.id } },
      select: { title: true },
    });
    if (!source) {
      throw new Error(t("errors.resumeNotFoundOrDenied"));
    }

    // All titles, not just the current page, so the suggestion never collides
    const existing = await prisma.resume.findMany({
      where: { profile: { userId: user.id } },
      select: { title: true },
    });

    return {
      success: true,
      data: buildCopyTitle(
        source.title,
        existing.map((r) => r.title),
      ),
    };
  } catch (error) {
    const msg = t("errors.copyTitleFailed");
    return handleError(error, msg);
  }
};

export const copyResume = async (
  resumeId: string,
  title: string,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();

    // Read outside the transaction so the SQLite write lock is held briefly
    const source = await prisma.resume.findUnique({
      where: { id: resumeId, profile: { userId: user.id } },
      select: resumeCopySelect,
    });
    if (!source) {
      throw new Error(t("errors.resumeNotFoundOrDenied"));
    }

    const existing = await prisma.resume.findMany({
      where: { profile: { userId: user.id } },
      select: { title: true },
    });
    const uniqueTitle = ensureUniqueTitle(
      title,
      existing.map((r) => r.title),
    );

    const created = await prisma.$transaction(
      (tx) => cloneResume(tx, source, { title: uniqueTitle, language: source.language }),
      { timeout: 15000 },
    );

    return { success: true, data: { id: created.id, title: uniqueTitle } };
  } catch (error) {
    const msg = t("errors.copyFailed");
    return handleError(error, msg);
  }
};
