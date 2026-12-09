"use server";
import prisma from "@/lib/db";
import { handleError } from "@/lib/utils";
import { SectionType } from "@/models/profile.model";
import {
  ResumeLanguageFormSchema,
  ResumeProjectFormSchema,
  ResumeVolunteeringFormSchema,
} from "@/models/resumeExtraForm.schema";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { revalidatePath } from "next/cache";
import { getTranslations } from "@/i18n/server";
import { assertResumeOwnership, requireUser } from "./shared";

// Resume builder R1 (owner 2026-12-09): projects, languages and volunteering.
// They come with the catalog templates, behind the «Шаблони резюме» switch:
// while it is off every action here refuses — a page opened before the switch
// went off still has its buttons. The resume is in English (D169), so the
// section headings are fixed, not typed.

type Kind = "project" | "language" | "volunteering";

const SECTION: Record<Kind, { type: SectionType; title: string }> = {
  project: { type: SectionType.PROJECT, title: "Projects" },
  language: { type: SectionType.LANGUAGE, title: "Languages" },
  volunteering: { type: SectionType.VOLUNTEERING, title: "Volunteering" },
};

type Result = { success: true; data?: unknown } | { success: false; message: string };

async function refuseWhenOff(): Promise<Result | null> {
  if (await isFeatureOff("resumeTemplates")) {
    const t = await getTranslations("profile");
    return { success: false, message: t("errors.resumeBuilderOff") };
  }
  return null;
}

// The section is looked up by the resume (already checked as the person's)
// and its type, never taken from the browser: a section id sent from a page
// could name someone else's resume.
async function sectionFor(resumeId: string, kind: Kind): Promise<string> {
  const { type, title } = SECTION[kind];
  const found = await prisma.resumeSection.findFirst({
    where: { resumeId, sectionType: type },
    select: { id: true },
  });
  if (found) return found.id;
  const created = await prisma.resumeSection.create({
    data: { resumeId, sectionTitle: title, sectionType: type },
    select: { id: true },
  });
  return created.id;
}

const ownEntry = (userId: string) => ({
  ResumeSection: { Resume: { profile: { userId } } },
});

const blankToNull = (value: string | null | undefined) =>
  value && value.trim() ? value.trim() : null;

export const saveResumeProject = async (input: unknown): Promise<Result> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();
    const off = await refuseWhenOff();
    if (off) return off;
    const data = ResumeProjectFormSchema.parse(input);
    await assertResumeOwnership(data.resumeId, user.id);
    const fields = {
      name: data.name,
      role: blankToNull(data.role),
      url: blankToNull(data.url),
      startDate: data.startDate ?? null,
      endDate: data.endDate ?? null,
      description: blankToNull(data.description),
    };
    const result = data.id
      ? await prisma.resumeProject.update({
          where: { id: data.id, ...ownEntry(user.id) },
          data: fields,
        })
      : await prisma.resumeProject.create({
          data: { ...fields, resumeSectionId: await sectionFor(data.resumeId, "project") },
        });
    revalidatePath(`/dashboard/profile/resume/${data.resumeId}`);
    return { success: true, data: result };
  } catch (error) {
    return handleError(error, t("errors.resumeEntrySaveFailed")) as Result;
  }
};

export const saveResumeLanguage = async (input: unknown): Promise<Result> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();
    const off = await refuseWhenOff();
    if (off) return off;
    const data = ResumeLanguageFormSchema.parse(input);
    await assertResumeOwnership(data.resumeId, user.id);
    const fields = { name: data.name, level: data.level };
    const result = data.id
      ? await prisma.resumeLanguage.update({
          where: { id: data.id, ...ownEntry(user.id) },
          data: fields,
        })
      : await prisma.resumeLanguage.create({
          data: { ...fields, resumeSectionId: await sectionFor(data.resumeId, "language") },
        });
    revalidatePath(`/dashboard/profile/resume/${data.resumeId}`);
    return { success: true, data: result };
  } catch (error) {
    return handleError(error, t("errors.resumeEntrySaveFailed")) as Result;
  }
};

export const saveResumeVolunteering = async (input: unknown): Promise<Result> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();
    const off = await refuseWhenOff();
    if (off) return off;
    const data = ResumeVolunteeringFormSchema.parse(input);
    await assertResumeOwnership(data.resumeId, user.id);
    const fields = {
      organization: data.organization,
      role: data.role,
      startDate: data.startDate,
      endDate: data.endDate ?? null,
      description: blankToNull(data.description),
    };
    const result = data.id
      ? await prisma.resumeVolunteering.update({
          where: { id: data.id, ...ownEntry(user.id) },
          data: fields,
        })
      : await prisma.resumeVolunteering.create({
          data: { ...fields, resumeSectionId: await sectionFor(data.resumeId, "volunteering") },
        });
    revalidatePath(`/dashboard/profile/resume/${data.resumeId}`);
    return { success: true, data: result };
  } catch (error) {
    return handleError(error, t("errors.resumeEntrySaveFailed")) as Result;
  }
};

// One delete for the three kinds; the section goes with its last entry so no
// empty heading is left on the resume.
export const deleteResumeEntry = async (kind: Kind, id: string): Promise<Result> => {
  const t = await getTranslations("profile");
  try {
    const user = await requireUser();
    const off = await refuseWhenOff();
    if (off) return off;
    if (!Object.hasOwn(SECTION, kind)) throw new Error(t("errors.resumeEntryNotFound"));
    const where = { id, ...ownEntry(user.id) };
    const select = { id: true, resumeSectionId: true, ResumeSection: { select: { resumeId: true } } };
    const entry =
      kind === "project"
        ? await prisma.resumeProject.findFirst({ where, select })
        : kind === "language"
          ? await prisma.resumeLanguage.findFirst({ where, select })
          : await prisma.resumeVolunteering.findFirst({ where, select });
    if (!entry) throw new Error(t("errors.resumeEntryNotFound"));

    await prisma.$transaction(async (tx) => {
      const byId = { where: { id: entry.id } };
      const inSection = { where: { resumeSectionId: entry.resumeSectionId } };
      let remaining: number;
      if (kind === "project") {
        await tx.resumeProject.delete(byId);
        remaining = await tx.resumeProject.count(inSection);
      } else if (kind === "language") {
        await tx.resumeLanguage.delete(byId);
        remaining = await tx.resumeLanguage.count(inSection);
      } else {
        await tx.resumeVolunteering.delete(byId);
        remaining = await tx.resumeVolunteering.count(inSection);
      }
      if (remaining === 0) {
        await tx.resumeSection.delete({ where: { id: entry.resumeSectionId } });
      }
    });

    revalidatePath(`/dashboard/profile/resume/${entry.ResumeSection.resumeId}`);
    return { success: true };
  } catch (error) {
    return handleError(error, t("errors.resumeEntryDeleteFailed")) as Result;
  }
};
