import { SectionType, type ResumeSection } from "@/models/profile.model";
import { resumeDateRange, resumeLevelText, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";

// The resume builder's R1 sections — projects, volunteering, languages — as
// plain rows for the Simple and Professional templates, which draw them with
// their own styles at the end of the resume. (The catalog templates place them
// themselves, CatalogTemplate.) Fixed texts in the resume's own language (D176).

export type ExtraEntry = { title: string; meta: string[]; body: string[] };
export type ExtraBlock = { heading: string; entries: ExtraEntry[] };


// A line the student started with "-", "*" or "•" is a bullet; it is drawn as
// "• " like the other sections' bullets, not as a raw hyphen.
const lines = (text: string | null | undefined) =>
  (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^[-*•]\s*/, "• "));
const SEP = " · "; // the separator both templates use in their meta lines

export function extraBlocks(sections: ResumeSection[] | undefined, lang: ResumeLang = "en"): ExtraBlock[] {
  const h = resumeTexts(lang).headings;
  const find = (type: SectionType) => sections?.find((s) => s.sectionType === type);
  const blocks: ExtraBlock[] = [];

  const projects = find(SectionType.PROJECT)?.projects ?? [];
  if (projects.length) {
    blocks.push({
      heading: h.projects,
      entries: projects.map((p) => ({
        title: p.name,
        meta: [
          [p.role, resumeDateRange(lang, p.startDate, p.endDate)]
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
      heading: h.volunteering,
      entries: volunteering.map((v) => ({
        title: v.role,
        meta: [`${v.organization}${SEP}${resumeDateRange(lang, v.startDate, v.endDate)}`],
        body: lines(v.description),
      })),
    });
  }

  const languages = find(SectionType.LANGUAGE)?.languages ?? [];
  if (languages.length) {
    blocks.push({
      heading: h.languages,
      entries: languages.map((l) => ({ title: `${l.name}: ${resumeLevelText(lang, l.level)}`, meta: [], body: [] })),
    });
  }

  return blocks;
}
