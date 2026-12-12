import { SectionType, type Resume } from "@/models/profile.model";

// Resume builder R2b: «Резюме готове на N %». The parts counted are the ones
// the plan marks required (knowledge base, «Конструктор резюме» §3): contacts
// (first and last name, desired position, email, phone), a summary, at least
// five skills, work experience — or projects for a student without it — and
// education. Each weighs the same; recommended parts (languages, links, city,
// certificates) do not lower the number.

export const READINESS_PARTS = [
  "contacts",
  "summary",
  "skills",
  "experience",
  "education",
] as const;
export type ReadinessPart = (typeof READINESS_PARTS)[number];
export const MIN_SKILLS = 5;

const filled = (v: string | null | undefined) => !!v && v.trim().length > 0;
const plainText = (html: string | null | undefined) =>
  (html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ");

export function resumeReadiness(resume: Pick<Resume, "ContactInfo" | "ResumeSections">) {
  const sections = resume.ResumeSections ?? [];
  const of = (type: SectionType) => sections.find((s) => s.sectionType === type);
  const c = resume.ContactInfo;
  const done: Record<ReadinessPart, boolean> = {
    contacts:
      !!c &&
      [c.firstName, c.lastName, c.headline, c.email, c.phone].every(filled),
    summary: filled(plainText(of(SectionType.SUMMARY)?.summary?.content)),
    skills: (of(SectionType.SKILLS)?.skills?.length ?? 0) >= MIN_SKILLS,
    experience:
      (of(SectionType.EXPERIENCE)?.workExperiences?.length ?? 0) > 0 ||
      (of(SectionType.PROJECT)?.projects?.length ?? 0) > 0,
    education: (of(SectionType.EDUCATION)?.educations?.length ?? 0) > 0,
  };
  const missing = READINESS_PARTS.filter((p) => !done[p]);
  const percent = Math.round(
    ((READINESS_PARTS.length - missing.length) / READINESS_PARTS.length) * 100,
  );
  return { percent, missing };
}
