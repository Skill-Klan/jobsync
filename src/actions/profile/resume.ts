"use server";
import prisma from "@/lib/db";
import { handleError } from "@/lib/utils";
import { APP_CONSTANTS } from "@/lib/constants";
import { resumeDetailInclude } from "@/lib/jobs/resumeDetailInclude";
import { requireUser, resumeListSelect } from "./shared";
import { createResume } from "./resumeUpload";
import { deleteFile } from "./files";
import { getTranslations } from "@/i18n/server";

export const getResumeList = async (
  page: number = 1,
  limit: number = APP_CONSTANTS.RECORDS_PER_PAGE,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();
    const where = { profile: { userId: user.id } };

    const [userRow, total] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { defaultResumeId: true },
      }),
      prisma.resume.count({ where }),
    ]);
    const defaultResumeId = userRow?.defaultResumeId ?? null;

    let rawData;
    if (defaultResumeId) {
      // Pin the default resume to the very first row so it always lands on
      // page 1, then page through the remaining resumes excluding it.
      const restWhere = { ...where, id: { not: defaultResumeId } };
      if (page === 1) {
        const [defaultResume, rest] = await Promise.all([
          prisma.resume.findFirst({
            where: { id: defaultResumeId, ...where },
            select: resumeListSelect,
          }),
          prisma.resume.findMany({
            where: restWhere,
            select: resumeListSelect,
            orderBy: { createdAt: "desc" },
            take: limit - 1,
          }),
        ]);
        rawData = defaultResume ? [defaultResume, ...rest] : rest;
      } else {
        rawData = await prisma.resume.findMany({
          where: restWhere,
          select: resumeListSelect,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit - 1,
          take: limit,
        });
      }
    } else {
      rawData = await prisma.resume.findMany({
        where,
        select: resumeListSelect,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      });
    }

    return { data: rawData, total, success: true };
  } catch (error) {
    const msg = t("errors.resumeListFailed");
    return handleError(error, msg);
  }
};

export const getResumeById = async (
  resumeId: string,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    if (!resumeId) {
      throw new Error(t("errors.resumeIdMissing"));
    }
    const user = await requireUser();

    const resume = await prisma.resume.findUnique({
      where: {
        id: resumeId,
        profile: { userId: user.id },
      },
      include: {
        ...resumeDetailInclude,
        // R7 (D179): the same resume in the other language, either way.
        translationOf: { select: { id: true, language: true } },
        translation: { select: { id: true, language: true } },
      },
    });
    return { data: resume, success: true };
  } catch (error) {
    const msg = t("errors.resumeFailed");
    return handleError(error, msg);
  }
};

export const saveResumeReviewResult = async (
  resumeId: string,
  reviewData: string,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();

    await prisma.resume.update({
      where: { id: resumeId, profile: { userId: user.id } },
      data: { reviewData },
    });

    return { success: true };
  } catch (error) {
    const msg = t("errors.reviewSaveFailed");
    return handleError(error, msg);
  }
};

// No file here: a create with a file goes through the upload route only
export const createResumeProfile = async (
  title: string,
): Promise<any | undefined> => createResume(title);

// Title only: the file is replaced through the upload route, never from here
export const editResume = async (
  id: string,
  title: string,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();

    const res = await prisma.resume.update({
      where: { id, profile: { userId: user.id } },
      data: { title },
    });
    return { success: true, data: res };
  } catch (error) {
    const msg = t("errors.resumeUpdateFailed");
    return handleError(error, msg);
  }
};

export const deleteResumeById = async (
  resumeId: string,
): Promise<any | undefined> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();

    // Verify ownership and get associated fileId
    const resume = await prisma.resume.findUnique({
      where: { id: resumeId, profile: { userId: user.id } },
      select: { FileId: true },
    });

    if (!resume) {
      throw new Error(t("errors.resumeNotFoundOrDenied"));
    }

    // Delete disk file + DB record before the resume row (avoid orphan on cascade failure)
    if (resume.FileId) {
      await deleteFile(resume.FileId);
    }

    await prisma.$transaction(async (tx) => {
      await tx.contactInfo.deleteMany({ where: { resumeId } });

      await tx.summary.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.workExperience.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.education.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.licenseOrCertification.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.skill.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.resumeProject.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.resumeLanguage.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.resumeVolunteering.deleteMany({
        where: { ResumeSection: { resumeId } },
      });
      await tx.resumeSection.deleteMany({ where: { resumeId } });

      await tx.resume.delete({
        where: { id: resumeId, profile: { userId: user.id } },
      });
    });
    return { success: true };
  } catch (error) {
    const msg = t("errors.resumeDeleteFailed");
    return handleError(error, msg);
  }
};
