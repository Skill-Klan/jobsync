import { format } from "date-fns";
import { uk as ukLocale } from "date-fns/locale";
import type { CatalogSection } from "./resumeCatalog.model";

// A resume is written in one language and its fixed texts follow it (resume
// builder R7; D176, D177): the section headings, the months, "Present", the
// language levels and the page numbers. What the person typed is never
// translated here — they translate it themselves on the other tab (D179).
export const RESUME_LANGUAGES = ["en", "uk"] as const;
export type ResumeLang = (typeof RESUME_LANGUAGES)[number];

// Every resume made before R7 is English (D169), and so is anything unknown.
export const coerceResumeLang = (value: unknown): ResumeLang =>
  value === "uk" ? "uk" : "en";

export const otherResumeLang = (lang: ResumeLang): ResumeLang =>
  lang === "en" ? "uk" : "en";

type ResumeTexts = {
  present: string;
  // "Page 1 of 2", as two pieces around the numbers so Word can fill them in.
  pageParts: [string, string];
  headings: Record<CatalogSection, string>;
  levels: Record<string, string>;
};

export const RESUME_TEXTS: Record<ResumeLang, ResumeTexts> = {
  en: {
    present: "Present",
    pageParts: ["Page ", " of "],
    headings: {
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
    },
    // CEFR levels as an English reader expects them.
    levels: {
      native: "Native",
      C2: "C2 (Proficient)",
      C1: "C1 (Advanced)",
      B2: "B2 (Upper-intermediate)",
      B1: "B1 (Intermediate)",
      A2: "A2 (Elementary)",
      A1: "A1 (Beginner)",
    },
  },
  // As Ukrainian resumes and job boards (DOU, Work.ua, robota.ua) word them.
  uk: {
    present: "дотепер",
    pageParts: ["Сторінка ", " з "],
    headings: {
      summary: "Про себе",
      profile: "Профіль",
      quals: "Ключові компетенції",
      skills: "Навички",
      experience: "Досвід роботи",
      education: "Освіта",
      courses: "Курси та сертифікати",
      certifications: "Сертифікати",
      projects: "Проєкти",
      languages: "Мови",
      volunteering: "Волонтерство",
    },
    levels: {
      native: "Рідна",
      C2: "C2 (вільне володіння)",
      C1: "C1 (просунутий)",
      B2: "B2 (вище середнього)",
      B1: "B1 (середній)",
      A2: "A2 (елементарний)",
      A1: "A1 (початковий)",
    },
  },
};

export const resumeTexts = (lang: unknown): ResumeTexts => RESUME_TEXTS[coerceResumeLang(lang)];

export const resumePageText = (lang: unknown, page: number, total: number): string => {
  const [before, between] = resumeTexts(lang).pageParts;
  return `${before}${page}${between}${total}`;
};

export const resumeLevelText = (lang: unknown, level: string): string =>
  resumeTexts(lang).levels[level] ?? level;

// "Jan 2024" / "лютий 2024": English keeps its short month; Ukrainian takes the
// whole standalone month, since its abbreviations ("верес.", "листоп.") read
// clumsily on a resume.
export const resumeMonthYear = (lang: unknown, date: Date | string): string =>
  coerceResumeLang(lang) === "uk"
    ? format(new Date(date), "LLLL yyyy", { locale: ukLocale })
    : format(new Date(date), "MMM yyyy");

// "Jan 2024 – Present" / "січень 2024 – дотепер".
export const resumeDateRange = (
  lang: unknown,
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
): string => {
  if (!start) return "";
  return `${resumeMonthYear(lang, start)} – ${end ? resumeMonthYear(lang, end) : resumeTexts(lang).present}`;
};

// A section title the builder itself suggested, in the other language, for the
// second-language version; a title the person wrote stays as it is, for them
// to translate.
export function translateSectionTitle(title: string, from: ResumeLang, to: ResumeLang): string {
  const key = (Object.keys(RESUME_TEXTS[from].headings) as CatalogSection[]).find(
    (k) => RESUME_TEXTS[from].headings[k].toLowerCase() === title.trim().toLowerCase(),
  );
  const extra = SECTION_TITLE_SYNONYMS[from][title.trim().toLowerCase()];
  if (key) return RESUME_TEXTS[to].headings[key];
  if (extra) return RESUME_TEXTS[to].headings[extra];
  return title;
}

const SECTION_TITLE_SYNONYMS: Record<ResumeLang, Record<string, CatalogSection>> = {
  en: {
    "work experience": "experience",
    "professional experience": "experience",
    "about me": "summary",
    "professional summary": "summary",
    "certificates": "certifications",
    "licenses & certifications": "certifications",
    "licenses and certifications": "certifications",
    "courses": "courses",
  },
  uk: {
    "досвід": "experience",
    "резюме": "summary",
    "навички та вміння": "skills",
    "сертифікати та курси": "courses",
    "курси": "courses",
  },
};
