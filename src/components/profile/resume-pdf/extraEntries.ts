import { format } from "date-fns";
import { SectionType, type ResumeSection } from "@/models/profile.model";

// The resume builder's R1 sections — projects, volunteering, languages — as
// plain rows for the Simple and Professional templates, which draw them with
// their own styles at the end of the resume. (The catalog templates place them
// themselves, CatalogTemplate.) English only (D37, D169).

export type ExtraEntry = { title: string; meta: string[]; body: string[] };
export type ExtraBlock = { heading: string; entries: ExtraEntry[] };

const LEVEL_TEXT: Record<string, string> = {
  native: "Native",
  C2: "C2 (Proficient)",
  C1: "C1 (Advanced)",
  B2: "B2 (Upper-intermediate)",
  B1: "B1 (Intermediate)",
  A2: "A2 (Elementary)",
  A1: "A1 (Beginner)",
};

const month = (d: Date | string) => format(new Date(d), "MMM yyyy");
// A line the student started with "-", "*" or "•" is a bullet; it is drawn as
// "• " like the other sections' bullets, not as a raw hyphen.
const lines = (text: string | null | undefined) =>
  (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^[-*•]\s*/, "• "));
const SEP = " · "; // the separator both templates use in their meta lines

export function extraBlocks(sections: ResumeSection[] | undefined): ExtraBlock[] {
  const find = (type: SectionType) => sections?.find((s) => s.sectionType === type);
  const blocks: ExtraBlock[] = [];

  const projects = find(SectionType.PROJECT)?.projects ?? [];
  if (projects.length) {
    blocks.push({
      heading: "Projects",
      entries: projects.map((p) => ({
        title: p.name,
        meta: [
          [p.role, p.startDate ? `${month(p.startDate)} – ${p.endDate ? month(p.endDate) : "Present"}` : ""]
            .filter(Boolean)
            .join(SEP),
          p.url ?? "",
        ].filter(Boolean),
        body: lines(p.description),
      })),
    });
  }

  const volunteering = find(SectionType.VOLUNTEERING)?.volunteering ?? [];
  if (volunteering.length) {
    blocks.push({
      heading: "Volunteering",
      entries: volunteering.map((v) => ({
        title: v.role,
        meta: [`${v.organization}${SEP}${month(v.startDate)} – ${v.endDate ? month(v.endDate) : "Present"}`],
        body: lines(v.description),
      })),
    });
  }

  const languages = find(SectionType.LANGUAGE)?.languages ?? [];
  if (languages.length) {
    blocks.push({
      heading: "Languages",
      entries: languages.map((l) => ({ title: `${l.name}: ${LEVEL_TEXT[l.level] ?? l.level}`, meta: [], body: [] })),
    });
  }

  return blocks;
}
