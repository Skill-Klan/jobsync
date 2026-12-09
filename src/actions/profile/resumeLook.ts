"use server";
import prisma from "@/lib/db";
import { handleError } from "@/lib/utils";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { getTranslations } from "@/i18n/server";
import { coerceResumeExportSettings } from "@/models/resumeExport.coerce";
import { requireUser } from "./shared";

// Resume builder R2 (owner 2026-12-09): a resume keeps its own PDF look —
// template, font, sizes, margins — in Resume.exportSettings. It comes with the
// catalog templates, behind the «Шаблони резюме» switch: while it is off this
// refuses. Whatever the browser sends is rebuilt by the same rule the page
// reads with, so only known keys and values in range are kept.

type Result = { success: true } | { success: false; message: string };

export const saveResumeExportSettings = async (
  resumeId: string,
  settings: unknown,
): Promise<Result> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();
    if (await isFeatureOff("resumeTemplates")) {
      return { success: false, message: t("errors.resumeBuilderOff") };
    }
    const look = coerceResumeExportSettings(settings, true);
    const { count } = await prisma.resume.updateMany({
      where: { id: resumeId, profile: { userId: user.id } },
      data: { exportSettings: JSON.stringify(look) },
    });
    if (count === 0) {
      return { success: false, message: t("errors.resumeNotFoundOrDenied") };
    }
    return { success: true };
  } catch (error) {
    return handleError(error, t("errors.resumeLookSaveFailed")) as Result;
  }
};
