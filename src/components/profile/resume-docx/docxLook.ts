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
  CATALOG_BIG_SUMMARY,
  CATALOG_BULLET_WIDTH,
  CATALOG_SEPARATOR,
  PAGE_NUMBER,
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
  type Space,
} from "@/models/resumeLook.model";
import type { ResumeLayout } from "@/models/resumeExport.model";

// The two original sheets keep their sizes in points at a base size of 11.
const BASE = 11;

// How a template looks in Word (R6, D174): the same typeface, header, headings
// and section order as its PDF, in one column. Every number comes from
// resumeLook.model, the table the PDF sheets read too; this file only picks
// them for a template. Sizes are multiples of the person's own base size.
//
// A deliberate difference: the short stroke under a heading (center-short,
// short-left) is not drawn — Word has no sound way to draw one (an empty 1 pt
// paragraph was a trap for the cursor and Google Docs stretches it), so the
// Word file keeps only the stroke's space.

/** A space in points at this base size. */
export const points = (space: Space, fs: number) => (space.em ?? 0) * fs + (space.pt ?? 0);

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
    /** Space over the headline, over the contacts, and under the header. */
    headlineBefore: Space;
    contactsBefore: Space;
    after: Space;
  };
  /** The body text's colour. */
  ink: string;
  heading: HeadingLook;
  /** Space under a heading. */
  headingAfter: Space;
  /** A bar down the left of every section. */
  leftBar?: PaddedRule;
  /** A light rule over every section. */
  divider?: PaddedRule;
  /** Catalog and Simple: the sections in print order. Professional lays out its own (generateResumeDocx). */
  sections: { key: CatalogSection; title: string }[];
  datesBelow: boolean;
  skillSep: string;
  /** The summary's size, in base sizes, and its line height (undefined: the document's). */
  summaryScale: number;
  summaryLineHeight?: number;
  /** The list marker's column, in base sizes, and the marker's colour. */
  list: { indent: number; color?: string };
  /** Page number size, in base sizes, and colour. */
  pageNumber: { scale: number; color: string };
};

const SHORT_RULE_SPACE = (h: HeadingLook): Space =>
  h.shape?.kind === "short" ? { em: h.shape.above + h.shape.below } : { em: CATALOG_HEADING_GAP };

function catalogLook(spec: CatalogTemplateSpec, id: CatalogTemplateId, lang: ResumeLang): DocxLook {
  const rules = catalogHeaderRules(spec);
  const section = catalogSectionRules(spec);
  const heading = CATALOG_HEADING_LOOK[spec.heading];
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
      contactSep: CATALOG_SEPARATOR,
      separatorColor: CATALOG_TEXT.separator,
      // Word has no band across the page's edge: the band becomes a thick rule over the name.
      above: rules.band ?? rules.above,
      below: rules.below,
      contactsAbove: rules.contactsAbove,
      headlineBefore: { em: CATALOG_TEXT.headline.gap },
      contactsBefore: { em: rules.contactsAbove?.gap ?? CATALOG_TEXT.contacts.gap },
      after: { em: CATALOG_TEXT.headerGap },
    },
    ink: CATALOG_INK,
    // Word goes without the short stroke (see above): the heading keeps its space.
    heading: heading.shape?.kind === "short" ? { ...heading, shape: undefined } : heading,
    headingAfter: SHORT_RULE_SPACE(heading),
    leftBar: section.leftBar,
    divider: section.divider,
    sections: catalogSectionOrder(id).map((key) => ({ key, title: resumeTexts(lang).headings[key] })),
    datesBelow: Boolean(spec.datesBelow),
    skillSep: ", ",
    summaryScale: spec.bigSummary ? CATALOG_BIG_SUMMARY.scale : 1,
    summaryLineHeight: spec.bigSummary ? CATALOG_BIG_SUMMARY.lineHeight : undefined,
    list: { indent: CATALOG_BULLET_WIDTH },
    pageNumber: { scale: PAGE_NUMBER.size / BASE, color: PAGE_NUMBER.catalog },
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
        headlineBefore: { pt: p.space.underName },
        contactsBefore: { pt: p.space.underHeadline },
        after: { pt: p.space.underHeaderRule },
      },
      ink: p.ink,
      heading: p.heading,
      headingAfter: { pt: p.space.underHeading },
      sections: [],
      datesBelow: false,
      skillSep: p.separator,
      summaryScale: 1,
      list: { indent: p.size.bullet / BASE, color: p.accent },
      pageNumber: { scale: PAGE_NUMBER.size / BASE, color: PAGE_NUMBER.professional },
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
      headlineBefore: { pt: s.space.underName },
      contactsBefore: { pt: s.space.underHeadline },
      after: { pt: s.space.underHeader },
    },
    ink: s.ink,
    heading: s.heading,
    headingAfter: { pt: s.space.underHeadingRule },
    sections: ownTitles(resume),
    datesBelow: false,
    skillSep: s.separator,
    summaryScale: 1,
    list: { indent: s.size.bullet / BASE },
    pageNumber: { scale: PAGE_NUMBER.size / BASE, color: PAGE_NUMBER.simple },
  };
}
