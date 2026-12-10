import { SectionType, type Resume } from "@/models/profile.model";
import { coerceResumeLang, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import {
  catalogSectionOrder,
  catalogTemplate,
  isCatalogTemplate,
  type CatalogSection,
  type CatalogTemplateId,
  type CatalogTemplateSpec,
} from "@/models/resumeCatalog.model";
import {
  CATALOG_BULLET_WIDTH,
  CATALOG_HEADING_GAP,
  CATALOG_HEADING_LOOK,
  CATALOG_INK,
  CATALOG_TEXT,
  PROFESSIONAL_LOOK,
  SIMPLE_LOOK,
  catalogHeaderRules,
  catalogNameScale,
  catalogSectionRules,
  type HeadingLook,
  type PaddedRule,
} from "@/models/resumeLook.model";
import type { ResumeLayout } from "@/models/resumeExport.model";

// How a template looks in Word (R6, D174): the same typeface, header, headings
// and section order as its PDF, in one column. Every number comes from
// resumeLook.model, the table the PDF sheets read too; this file only picks
// them for a template. Sizes are multiples of the person's own base size.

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
    separatorColor: string;
    /** A band or rule above the name. */
    above?: PaddedRule;
    /** A rule under the whole header. */
    below?: PaddedRule;
    /** A thin rule between the headline and the contacts. */
    contactsAbove?: PaddedRule;
  };
  /** The body text's colour. */
  ink: string;
  heading: HeadingLook;
  /** Space under a heading, in base sizes. */
  headingGap: number;
  /** A bar down the left of every section. */
  leftBar?: PaddedRule;
  /** A light rule over every section. */
  divider?: PaddedRule;
  /** Catalog and Simple: the sections in print order. Professional lays out its own (generateResumeDocx). */
  sections: { key: CatalogSection; title: string }[];
  datesBelow: boolean;
  skillSep: string;
  bigSummary: boolean;
  /** The list marker's column, in base sizes, and the marker's colour. */
  list: { indent: number; color?: string };
};

function catalogLook(spec: CatalogTemplateSpec, id: CatalogTemplateId, lang: ResumeLang): DocxLook {
  const rules = catalogHeaderRules(spec);
  const section = catalogSectionRules(spec);
  return {
    header: {
      center: spec.header === "center",
      nameScale: catalogNameScale(spec.header),
      nameBold: spec.header !== "left-big",
      headlineScale: CATALOG_TEXT.headline.scale,
      headlineColor: CATALOG_TEXT.headline.color,
      headlineCaps: false,
      contactsScale: CATALOG_TEXT.contacts.scale,
      contactsColor: CATALOG_TEXT.contacts.color,
      contactSep: " | ",
      separatorColor: CATALOG_TEXT.separator,
      // Word has no band across the page's edge: the band becomes a thick rule over the name.
      above: rules.band ?? rules.above,
      below: rules.below,
      contactsAbove: rules.contactsAbove,
    },
    ink: CATALOG_INK,
    heading: CATALOG_HEADING_LOOK[spec.heading],
    headingGap: CATALOG_HEADING_GAP,
    leftBar: section.leftBar,
    divider: section.divider,
    sections: catalogSectionOrder(id).map((key) => ({ key, title: resumeTexts(lang).headings[key] })),
    datesBelow: Boolean(spec.datesBelow),
    skillSep: ", ",
    bigSummary: Boolean(spec.bigSummary),
    list: { indent: CATALOG_BULLET_WIDTH },
  };
}

// The Simple sheet prints the section titles the resume holds, in its own
// fixed order, with projects, volunteering and languages after the rest.
function ownTitles(resume: Resume) {
  const h = resumeTexts(resume.language).headings;
  const title = (type: SectionType, fallback: string) =>
    resume.ResumeSections?.find((s) => s.sectionType === type)?.sectionTitle || fallback;
  return [
    { key: "summary" as const, title: h.summary },
    { key: "skills" as const, title: title(SectionType.SKILLS, h.skills) },
    { key: "experience" as const, title: title(SectionType.EXPERIENCE, h.experience) },
    { key: "education" as const, title: title(SectionType.EDUCATION, h.education) },
    { key: "certifications" as const, title: title(SectionType.CERTIFICATION, h.certifications) },
    { key: "projects" as const, title: h.projects },
    { key: "volunteering" as const, title: h.volunteering },
    { key: "languages" as const, title: h.languages },
  ];
}

// The two original sheets keep their sizes in points at a base size of 11.
const BASE = 11;

export function docxLook(template: ResumeLayout, resume: Resume): DocxLook {
  if (isCatalogTemplate(template)) {
    return catalogLook(catalogTemplate(template), template, coerceResumeLang(resume.language));
  }
  if (template === "professional") {
    const p = PROFESSIONAL_LOOK;
    return {
      header: {
        center: false,
        nameScale: p.size.name / BASE,
        nameBold: true,
        headlineScale: p.size.headline / BASE,
        headlineColor: p.accent,
        headlineCaps: true,
        contactsScale: p.size.contacts / BASE,
        contactsColor: p.ink,
        contactSep: p.separator,
        separatorColor: p.ink,
        below: p.headerRule,
      },
      ink: p.ink,
      heading: p.heading,
      headingGap: 6 / BASE,
      sections: [],
      datesBelow: false,
      skillSep: p.separator,
      bigSummary: false,
      list: { indent: p.size.bullet / BASE, color: p.accent },
    };
  }
  const s = SIMPLE_LOOK;
  return {
    header: {
      center: false,
      nameScale: s.size.name / BASE,
      nameBold: true,
      headlineScale: s.size.headline / BASE,
      headlineColor: s.ink,
      headlineCaps: false,
      contactsScale: s.size.contacts / BASE,
      contactsColor: s.contactsColor,
      contactSep: s.separator,
      separatorColor: s.contactsColor,
    },
    ink: s.ink,
    heading: s.heading,
    headingGap: 6 / BASE,
    sections: ownTitles(resume),
    datesBelow: false,
    skillSep: s.separator,
    bigSummary: false,
    list: { indent: s.size.bullet / BASE },
  };
}
