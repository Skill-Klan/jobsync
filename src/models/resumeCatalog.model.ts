// The catalog of plain resume templates: one column, black on white, no photo,
// English headings — every one drawn by the same CatalogTemplate sheet, so the
// ATS rules live in one place and a template is only data.
//
// Sizes are kept in the units the templates were designed in — CSS pixels on a
// 794 px wide A4 sheet — and converted to points once, in catalogDefaults.

// What a template may print, in the order it prints it. Projects, languages
// and volunteering (R1) are placed as in the gallery the owner chose from;
// interests, which Job does not store, are left out.
export type CatalogSection =
  | "summary" // the summary, headed "Summary"
  | "profile" // the summary, headed "Profile"
  | "quals" // the summary, headed "Summary of Qualifications"
  | "skills"
  | "experience"
  | "education"
  | "courses" // certifications, headed "Courses and Certificates"
  | "certifications"
  | "projects"
  | "languages"
  | "volunteering";

export type CatalogHeader =
  | "center"
  | "left"
  | "left-small"
  | "left-big"
  | "left-rule"
  | "letter";

export type CatalogHeading =
  | "bold"
  | "caps"
  | "caps-grey"
  | "caps-rule"
  | "caps-over"
  | "center-short"
  | "serif-center"
  | "short-left"
  | "side-rule"
  | "rule-caps"
  | "underline"
  | "thick"
  | "leftbar"
  | "divider";

export type CatalogTemplateSpec = {
  id: string;
  /** Place in the owner's ranking (D170), 1 is best. */
  rank: number;
  name: { en: string; uk: string };
  family: "sans" | "serif";
  /** Body size, CSS px on a 794 px A4. */
  fs: number;
  /** Page margin, CSS px. */
  m: number;
  lh?: number;
  header: CatalogHeader;
  heading: CatalogHeading;
  order: readonly CatalogSection[];
  /** Dates on a line of their own under the employer, not after it. */
  datesBelow?: boolean;
  /** A larger summary — for a long gap or a career change. */
  bigSummary?: boolean;
  /** A black band across the top of the first page. */
  topBand?: boolean;
  /** Space between sections, in body sizes. */
  gap?: number;
};

// Section orders the templates share.
const C1 = ["experience", "projects", "education", "skills", "languages"] as const;
const C3 = ["summary", "skills", "experience", "projects", "education", "courses", "languages"] as const;
const C4 = ["summary", "projects", "skills", "experience", "education", "languages"] as const;
const C5 = ["summary", "skills", "projects", "experience", "education", "courses"] as const;
const C6 = ["profile", "experience", "projects", "education", "skills", "languages"] as const;
const C7 = ["experience", "projects", "education", "skills"] as const;
const C9 = ["profile", "education", "experience", "volunteering", "skills"] as const;

// Ordered by rank. Names follow the gallery the owner chose from, without its
// grade words (D178): the ids keep them, since people's saved settings hold them.
export const RESUME_CATALOG = [
  { id: "harvard", rank: 1, name: { en: "Harvard", uk: "Гарвард" }, family: "serif", fs: 15.5, m: 62, header: "center", heading: "center-short", order: C1 },
  { id: "junior-qa", rank: 2, name: { en: "QA Engineer", uk: "QA-інженер" }, family: "sans", fs: 13.5, m: 44, header: "left", heading: "caps-rule", order: C3 },
  { id: "junior-ba", rank: 3, name: { en: "Business Analyst", uk: "Бізнес-аналітик" }, family: "sans", fs: 13.5, m: 52, header: "left", heading: "side-rule", order: C3 },
  { id: "career-change", rank: 4, name: { en: "Career change", uk: "Перехід" }, family: "sans", fs: 13.5, m: 52, header: "left", heading: "caps-rule", order: C5 },
  { id: "qualifications", rank: 5, name: { en: "Qualifications", uk: "Кваліфікація" }, family: "sans", fs: 13.5, m: 52, header: "center", heading: "caps-rule", order: ["quals", "experience", "projects", "education"] },
  { id: "classic", rank: 6, name: { en: "Classic", uk: "Класика" }, family: "serif", fs: 14, m: 54, header: "center", heading: "caps-rule", order: C1 },
  { id: "engineering", rank: 7, name: { en: "Engineering", uk: "Інженерний" }, family: "serif", fs: 14, m: 56, header: "left", heading: "side-rule", order: C1 },
  { id: "compact-line", rank: 8, name: { en: "Compact line", uk: "Компакт-лінія" }, family: "sans", fs: 13.5, m: 44, header: "left", heading: "caps-rule", order: C1 },
  { id: "tech-student", rank: 9, name: { en: "Tech student", uk: "Технічний студент" }, family: "sans", fs: 14, m: 54, header: "center", heading: "caps", order: ["summary", "education", "skills", "experience", "projects"] },
  { id: "tech-minimal", rank: 10, name: { en: "Tech minimal", uk: "Технічний мінімал" }, family: "sans", fs: 13.5, m: 40, header: "center", heading: "caps-rule", order: ["skills", "experience", "projects", "education"] },
  { id: "hybrid", rank: 11, name: { en: "Hybrid", uk: "Гібрид" }, family: "serif", fs: 14, m: 56, header: "left", heading: "rule-caps", order: ["summary", "skills", "experience", "education", "courses"] },
  { id: "profile", rank: 12, name: { en: "Profile", uk: "Профіль" }, family: "sans", fs: 13.5, m: 54, header: "center", heading: "caps-over", order: C6 },
  { id: "calm-weight", rank: 13, name: { en: "Calm weight", uk: "Спокійна вага" }, family: "serif", fs: 15, m: 62, header: "left-big", heading: "short-left", order: ["summary", "experience", "education", "skills"] },
  { id: "uk-cv", rank: 14, name: { en: "UK CV", uk: "UK CV" }, family: "sans", fs: 13.5, m: 52, header: "center", heading: "caps-rule", order: C9 },
  { id: "engineering-classic", rank: 15, name: { en: "Engineering classic", uk: "Engineering classic" }, family: "sans", fs: 14, m: 54, header: "left-rule", heading: "caps", order: C1 },
  { id: "onyx", rank: 16, name: { en: "Onyx", uk: "Онікс" }, family: "sans", fs: 13.5, m: 52, header: "left", heading: "caps", order: C1 },
  { id: "student", rank: 17, name: { en: "Student", uk: "Студент" }, family: "serif", fs: 14.5, m: 58, header: "center", heading: "serif-center", order: ["education", "experience", "volunteering", "skills", "languages"] },
  { id: "thin-dividers", rank: 18, name: { en: "Thin dividers", uk: "Тонкі роздільники" }, family: "sans", fs: 13.5, m: 50, header: "left", heading: "divider", order: C1, datesBelow: true },
  { id: "easy-reading", rank: 19, name: { en: "Easy reading", uk: "Легке читання" }, family: "sans", fs: 15, m: 58, header: "left", heading: "bold", order: ["summary", "experience", "education", "skills"] },
  { id: "letterhead", rank: 20, name: { en: "Letterhead", uk: "Бланк листа" }, family: "serif", fs: 14, m: 58, header: "letter", heading: "bold", order: C6 },
  { id: "black-line", rank: 21, name: { en: "Black line", uk: "Чорна лінія" }, family: "sans", fs: 13.5, m: 54, header: "left-big", heading: "thick", order: C1 },
  { id: "left-bar", rank: 22, name: { en: "Left bar", uk: "Ліва риска" }, family: "sans", fs: 13.5, m: 48, header: "left", heading: "leftbar", order: C7 },
  { id: "airy", rank: 23, name: { en: "Airy", uk: "Повітря" }, family: "sans", fs: 13.5, m: 72, header: "left", heading: "caps-grey", order: C7, gap: 1.5 },
  { id: "top-line", rank: 24, name: { en: "Top line", uk: "Верхня лінія" }, family: "sans", fs: 13.5, m: 54, header: "left", heading: "caps", order: C7, topBand: true },
  { id: "first-role", rank: 25, name: { en: "First role", uk: "Перша роль" }, family: "sans", fs: 14, m: 58, header: "left-small", heading: "bold", order: ["summary", "education", "projects", "volunteering", "experience", "skills"] },
  { id: "junior-dou", rank: 26, name: { en: "DOU", uk: "DOU" }, family: "sans", fs: 14.5, m: 56, header: "center", heading: "bold", order: ["skills", "experience", "education", "courses", "languages"] },
  { id: "junior-pm", rank: 27, name: { en: "Project Manager", uk: "Проєктний менеджер" }, family: "serif", fs: 13.5, m: 46, header: "center", heading: "thick", order: C3 },
  { id: "portfolio", rank: 28, name: { en: "Portfolio", uk: "Портфоліо" }, family: "sans", fs: 14, m: 56, header: "left", heading: "bold", order: C4 },
  { id: "pet-projects", rank: 29, name: { en: "Pet projects", uk: "Пет-проєкти" }, family: "sans", fs: 14, m: 56, header: "left", heading: "underline", order: ["summary", "experience", "skills", "projects", "education"] },
  { id: "comeback", rank: 30, name: { en: "Comeback", uk: "Повернення" }, family: "serif", fs: 14, m: 60, lh: 1.6, header: "left", heading: "bold", order: ["summary", "experience", "education", "skills"], bigSummary: true },
] as const satisfies readonly CatalogTemplateSpec[];

export type CatalogTemplateId = (typeof RESUME_CATALOG)[number]["id"];

const BY_ID = new Map<string, CatalogTemplateSpec>(
  RESUME_CATALOG.map((t) => [t.id, t]),
);

export function isCatalogTemplate(id: string): id is CatalogTemplateId {
  return BY_ID.has(id);
}

export function catalogTemplate(id: CatalogTemplateId): CatalogTemplateSpec {
  return BY_ID.get(id)!;
}

const SUMMARY_KEYS: readonly CatalogSection[] = ["summary", "profile", "quals"];
const CERT_KEYS: readonly CatalogSection[] = ["courses", "certifications"];

// The order the sheet prints in. A template never drops what a student filled
// in: a summary its order lacks goes first, and skills, experience, education
// or certifications it lacks go last.
export function catalogSectionOrder(id: CatalogTemplateId): CatalogSection[] {
  const order = [...catalogTemplate(id).order] as CatalogSection[];
  if (!order.some((k) => SUMMARY_KEYS.includes(k))) order.unshift("summary");
  for (const key of ["experience", "education", "skills"] as const) {
    if (!order.includes(key)) order.push(key);
  }
  if (!order.some((k) => CERT_KEYS.includes(k))) order.push("certifications");
  // Nothing the student filled is dropped: an R1 section the template does not
  // place goes at the end.
  for (const key of ["projects", "volunteering", "languages"] as const) {
    if (!order.includes(key)) order.push(key);
  }
  return order;
}

export const CATALOG_HEADINGS: Record<CatalogSection, string> = {
  summary: "Summary",
  profile: "Profile",
  quals: "Summary of Qualifications",
  skills: "Skills",
  experience: "Experience",
  education: "Education",
  courses: "Courses and Certificates",
  certifications: "Certifications",
  projects: "Projects",
  languages: "Languages",
  volunteering: "Volunteering",
};

// 1 CSS px on the 794 px sheet = 0.75 pt on A4.
const PX_TO_PT = 0.75;
const roundToStep = (value: number, step: number) =>
  Math.round(value / step) * step;

// The settings a template opens with, on the export settings' own steps
// (font size 0.5 pt, margins 2 pt, line height 0.05).
export function catalogDefaults(spec: CatalogTemplateSpec) {
  const fontSize = roundToStep(spec.fs * PX_TO_PT, 0.5);
  const margin = roundToStep(spec.m * PX_TO_PT, 2);
  return {
    font: spec.family === "serif" ? ("times" as const) : ("helvetica" as const),
    fontSize,
    lineHeight: Math.round(roundToStep(spec.lh ?? 1.4, 0.05) * 100) / 100,
    marginVertical: margin,
    marginHorizontal: margin,
    sectionSpacing: Math.round(fontSize * (spec.gap ?? 1)),
    entrySpacing: 6,
    showPageNumbers: true,
  };
}
