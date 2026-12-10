import { SectionType, type Resume } from "@/models/profile.model";
import { coerceResumeLang, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import {
  catalogSectionOrder,
  catalogTemplate,
  isCatalogTemplate,
  type CatalogSection,
  type CatalogTemplateSpec,
} from "@/models/resumeCatalog.model";
import type { ResumeLayout } from "@/models/resumeExport.model";

// How a template looks in Word (R6, D174): the same typeface, header, headings
// and section order as its PDF, in one column. Sizes are multiples of the
// person's own base size; borders are in eighths of a point, as Word keeps them.

export type Border = { size: number; color: string };

export type HeadingLook = {
  bold: boolean;
  caps: boolean;
  underline?: boolean;
  center?: boolean;
  color?: string;
  /** Size, in base sizes. */
  scale: number;
  below?: Border;
  above?: Border;
};

export type DocxLook = {
  header: {
    center: boolean;
    /** Name size, in base sizes. */
    nameScale: number;
    nameBold: boolean;
    headlineScale: number;
    headlineColor: string;
    headlineCaps: boolean;
    contactsScale: number;
    contactsColor: string;
    contactSep: string;
    /** A band or rule above the name. */
    above?: Border;
    /** A rule under the whole header. */
    below?: Border;
    /** A thin rule between the headline and the contacts. */
    contactsAbove?: Border;
  };
  heading: HeadingLook;
  /** A bar down the left of every section. */
  leftBar?: Border;
  /** A light rule over every section. */
  divider?: Border;
  sections: { key: CatalogSection; title: string }[];
  datesBelow: boolean;
  skillSep: string;
  bigSummary: boolean;
};

const BLACK = "111111";
const rule = (points: number, color = BLACK): Border => ({ size: Math.round(points * 8), color });

function catalogHeading(spec: CatalogTemplateSpec): HeadingLook {
  const base: HeadingLook = { bold: true, caps: false, scale: 1.06 };
  const caps = { ...base, caps: true };
  switch (spec.heading) {
    case "bold":
    case "short-left":
    case "leftbar":
      return base;
    case "caps":
      return caps;
    case "caps-grey":
      return { ...caps, color: "555555" };
    case "caps-rule":
      return { ...caps, below: rule(0.75) };
    case "caps-over":
      return { ...caps, above: rule(0.75) };
    case "center-short":
      return { ...caps, center: true, scale: 1.02 };
    case "serif-center":
      return { ...base, center: true, scale: 1.25 };
    case "side-rule":
      return { ...base, below: rule(0.75) };
    case "rule-caps":
      return { ...caps, scale: 0.98, below: rule(0.5, "555555") };
    case "underline":
      return { ...base, underline: true };
    case "thick":
      return { ...caps, below: rule(2.25) };
    case "divider":
      return { ...caps, scale: 0.95, color: "444444" };
  }
}

function catalogLook(
  spec: CatalogTemplateSpec,
  id: Parameters<typeof catalogSectionOrder>[0],
  lang: ResumeLang,
): DocxLook {
  return {
    header: {
      center: spec.header === "center",
      nameScale: spec.header === "left-small" ? 1.5 : spec.header === "left-big" ? 3 : 2.25,
      nameBold: spec.header !== "left-big",
      headlineScale: 1.12,
      headlineColor: "222222",
      headlineCaps: false,
      contactsScale: 0.92,
      contactsColor: "333333",
      contactSep: " | ",
      above: spec.topBand ? rule(5) : spec.header === "letter" ? rule(1.5) : undefined,
      below: spec.header === "left-rule" ? rule(0.75) : undefined,
      contactsAbove: spec.header === "letter" ? rule(0.75, "999999") : undefined,
    },
    heading: catalogHeading(spec),
    leftBar: spec.heading === "leftbar" ? rule(2.25) : undefined,
    divider: spec.heading === "divider" ? rule(0.75, "BBBBBB") : undefined,
    sections: catalogSectionOrder(id).map((key) => ({ key, title: resumeTexts(lang).headings[key] })),
    datesBelow: Boolean(spec.datesBelow),
    skillSep: ", ",
    bigSummary: Boolean(spec.bigSummary),
  };
}

// The two original sheets print the section titles the resume holds, in their
// own fixed order, with projects, volunteering and languages after the rest.
function ownTitles(resume: Resume, summaryTitle: string | null) {
  const h = resumeTexts(resume.language).headings;
  const title = (type: SectionType, fallback: string) =>
    resume.ResumeSections?.find((s) => s.sectionType === type)?.sectionTitle || fallback;
  return [
    { key: "summary" as const, title: summaryTitle ?? title(SectionType.SUMMARY, h.summary) },
    { key: "skills" as const, title: title(SectionType.SKILLS, h.skills) },
    { key: "experience" as const, title: title(SectionType.EXPERIENCE, h.experience) },
    { key: "education" as const, title: title(SectionType.EDUCATION, h.education) },
    { key: "certifications" as const, title: title(SectionType.CERTIFICATION, h.certifications) },
    { key: "projects" as const, title: h.projects },
    { key: "volunteering" as const, title: h.volunteering },
    { key: "languages" as const, title: h.languages },
  ];
}

const ACCENT = "34506E";

export function docxLook(template: ResumeLayout, resume: Resume): DocxLook {
  if (isCatalogTemplate(template)) return catalogLook(catalogTemplate(template), template, coerceResumeLang(resume.language));
  if (template === "professional") {
    return {
      header: {
        center: false,
        nameScale: 24 / 11,
        nameBold: true,
        headlineScale: 12 / 11,
        headlineColor: ACCENT,
        headlineCaps: true,
        contactsScale: 10 / 11,
        contactsColor: "1A1A1A",
        contactSep: " · ",
        below: rule(2, "000000"),
      },
      heading: { bold: true, caps: true, scale: 1, color: ACCENT, below: rule(0.75, ACCENT) },
      sections: ownTitles(resume, null),
      datesBelow: false,
      skillSep: " · ",
      bigSummary: false,
    };
  }
  return {
    header: {
      center: false,
      nameScale: 20 / 11,
      nameBold: true,
      headlineScale: 12 / 11,
      headlineColor: "000000",
      headlineCaps: false,
      contactsScale: 10 / 11,
      contactsColor: "444444",
      contactSep: " · ",
    },
    heading: { bold: true, caps: true, scale: 1, below: rule(0.5, "000000") },
    sections: ownTitles(resume, resumeTexts(resume.language).headings.summary),
    datesBelow: false,
    skillSep: " · ",
    bigSummary: false,
  };
}
