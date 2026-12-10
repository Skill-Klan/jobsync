"use server";
import prisma from "@/lib/db";
import { handleError } from "@/lib/utils";
import { getTranslations } from "@/i18n/server";
import type { ResumeLang } from "@/models/resumeLanguage.model";
import { requireUser } from "./shared";
import { ResumeLanguageError, changeLanguage, makeTranslation } from "./resumeTranslation";

type Fallback = "resumeLanguage.errors.translationFailed" | "resumeLanguage.errors.languageFailed";

const message = async (error: unknown, fallback: Fallback) => {
  const t = await getTranslations("profile");
  if (error instanceof ResumeLanguageError) {
    if (error.code === "notFound") return t("errors.resumeNotFoundOrDenied");
    return t(error.code === "isTranslation" ? "resumeLanguage.errors.isTranslation" : "resumeLanguage.errors.hasTranslation");
  }
  return t(fallback);
};

// Resume builder R7 (D179): the tab «+ English» / «+ Українська».
export const createResumeTranslation = async (resumeId: string): Promise<any | undefined> => {
  try {
    const user = await requireUser();
    const data = await makeTranslation(prisma, user.id, resumeId);
    return { success: true, data };
  } catch (error) {
    if (error instanceof ResumeLanguageError) return { success: false, message: await message(error, "resumeLanguage.errors.translationFailed") };
    return handleError(error, await message(error, "resumeLanguage.errors.translationFailed"));
  }
};

export const setResumeLanguage = async (
  resumeId: string,
  language: ResumeLang,
): Promise<any | undefined> => {
  try {
    const user = await requireUser();
    await changeLanguage(prisma, user.id, resumeId, language);
    return { success: true };
  } catch (error) {
    if (error instanceof ResumeLanguageError) return { success: false, message: await message(error, "resumeLanguage.errors.languageFailed") };
    return handleError(error, await message(error, "resumeLanguage.errors.languageFailed"));
  }
};
