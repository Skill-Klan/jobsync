// @vitest-environment node
// Requirement — D167–D170: thirty plain one-column resume templates, black on
// white, no photo, English only, every one ATS-friendly. "ATS-friendly" is
// checked the way a parser sees it: the text read back from the real PDF the
// real renderer produced, never our own styles.
//   - the name comes first; e-mail, phone and links come out whole;
//   - section headings are English, in the template's order, each a whole word
//     (wide letter-spacing makes a parser read "E X P E R I E N C E");
//   - each job keeps its dates right after its employer, and jobs keep their order;
//   - nothing the student filled in is dropped by a template;
//   - projects, languages and volunteering (R1, 2026-12-09) sit where the
//     gallery the owner chose from put them; a template that has no place for
//     one prints it at the end rather than dropping it;
//   - body text is at least 10 pt, and only clean-parsing fonts are embedded.
import { generateResumePdfBlob } from "@/components/profile/resume-pdf/generateResumePdf";
import {
  RESUME_LAYOUT_LABELS,
  RESUME_TEMPLATE_DEFAULTS,
} from "@/models/resumeExport.model";
import {
  RESUME_CATALOG,
  catalogSectionOrder,
} from "@/models/resumeCatalog.model";
import { coerceResumeExportSettings } from "@/components/profile/resume-container/useResumeExportSettings";

import {
  FONTS,
  embeddedFonts,
  installDomParser,
  readPdf,
  resume,
  textRuns,
  type Run,
} from "./helpers/resumeAts";

beforeAll(installDomParser);

// Where the gallery the owner chose from (D170) put the R1 sections, among the
// sections Job stores — the source for the order, not catalogSectionOrder.
const GALLERY_ORDER: Record<string, string[]> = {
  "harvard": ["experience", "projects", "education", "skills", "languages"],
  "junior-qa": ["summary", "skills", "experience", "projects", "education", "courses", "languages"],
  "junior-ba": ["summary", "skills", "experience", "projects", "education", "courses", "languages"],
  "career-change": ["summary", "skills", "projects", "experience", "education", "courses"],
  "qualifications": ["quals", "experience", "projects", "education"],
  "classic": ["experience", "projects", "education", "skills", "languages"],
  "engineering": ["experience", "projects", "education", "skills", "languages"],
  "compact-line": ["experience", "projects", "education", "skills", "languages"],
  "tech-student": ["summary", "education", "skills", "experience", "projects"],
  "tech-minimal": ["skills", "experience", "projects", "education"],
  "hybrid": ["summary", "skills", "experience", "education", "courses"],
  "profile": ["profile", "experience", "projects", "education", "skills", "languages"],
  "calm-weight": ["summary", "experience", "education", "skills"],
  "uk-cv": ["profile", "education", "experience", "volunteering", "skills"],
  "engineering-classic": ["experience", "projects", "education", "skills", "languages"],
  "onyx": ["experience", "projects", "education", "skills", "languages"],
  "student": ["education", "experience", "volunteering", "skills", "languages"],
  "thin-dividers": ["experience", "projects", "education", "skills", "languages"],
  "easy-reading": ["summary", "experience", "education", "skills"],
  "letterhead": ["profile", "experience", "projects", "education", "skills", "languages"],
  "black-line": ["experience", "projects", "education", "skills", "languages"],
  "left-bar": ["experience", "projects", "education", "skills"],
  "airy": ["experience", "projects", "education", "skills"],
  "top-line": ["experience", "projects", "education", "skills"],
  "first-role": ["summary", "education", "projects", "volunteering", "experience", "skills"],
  "junior-dou": ["skills", "experience", "education", "courses", "languages"],
  "junior-pm": ["summary", "skills", "experience", "projects", "education", "courses", "languages"],
  "portfolio": ["summary", "projects", "skills", "experience", "education", "languages"],
  "pet-projects": ["summary", "experience", "skills", "projects", "education"],
  "comeback": ["summary", "experience", "education", "skills"],
};

describe("the template catalog", () => {
  it("holds the thirty templates the owner kept (D170), each selectable", () => {
    expect(RESUME_CATALOG).toHaveLength(30);
    const ids = RESUME_CATALOG.map((t) => t.id);
    expect(new Set(ids).size).toBe(30);
    for (const id of ids) {
      expect(RESUME_LAYOUT_LABELS[id]).toBeTruthy();
      expect(RESUME_TEMPLATE_DEFAULTS[id].template).toBe(id);
    }
  });

  it("keeps the two templates people already chose", () => {
    expect(coerceResumeExportSettings({ template: "simple" }).template).toBe("simple");
    expect(coerceResumeExportSettings({ template: "professional" }).template).toBe("professional");
  });

  it("restores a saved catalog template with its own defaults", () => {
    const [first] = RESUME_CATALOG;
    const settings = coerceResumeExportSettings({ template: first.id });
    expect(settings).toEqual(RESUME_TEMPLATE_DEFAULTS[first.id]);
  });

  it("places projects, languages and volunteering as the gallery did, and never drops one", () => {
    for (const t of RESUME_CATALOG) {
      const gallery = GALLERY_ORDER[t.id];
      expect(gallery, t.id).toBeDefined();
      const order: string[] = catalogSectionOrder(t.id);
      expect(order.filter((k) => gallery.includes(k)), t.id).toEqual(gallery);
      for (const key of ["projects", "languages", "volunteering"]) {
        expect(order, `${t.id} ${key}`).toContain(key);
      }
    }
  });

  it("sets body text at 10 pt or more and keeps margins within the settings' range", () => {
    for (const t of RESUME_CATALOG) {
      const s = RESUME_TEMPLATE_DEFAULTS[t.id];
      expect(s.fontSize, t.id).toBeGreaterThanOrEqual(10);
      expect(s.marginHorizontal, t.id).toBeGreaterThanOrEqual(18);
      expect(s.marginHorizontal, t.id).toBeLessThanOrEqual(90);
      expect(s.font, t.id).not.toBe("courier");
    }
  });
});

// What the template prints for each section, in English (D37, D169).
const HEADING = {
  summary: "SUMMARY",
  profile: "PROFILE",
  quals: "SUMMARY OF QUALIFICATIONS",
  skills: "SKILLS",
  experience: "EXPERIENCE",
  education: "EDUCATION",
  courses: "COURSES AND CERTIFICATES",
  certifications: "CERTIFICATIONS",
  projects: "PROJECTS",
  languages: "LANGUAGES",
  volunteering: "VOLUNTEERING",
} as const;

describe.each(RESUME_CATALOG.map((t) => [t.id, t] as const))(
  "template %s, read back as a parser reads it",
  (id) => {
    let text = "";
    let upper = "";
    let pages = 0;
    let fonts: string[] = [];
    let runs: Run[] = [];

    beforeAll(async () => {
      const { blob } = await generateResumePdfBlob(resume, RESUME_TEMPLATE_DEFAULTS[id], FONTS);
      ({ text, pages } = await readPdf(blob));
      upper = text.toUpperCase();
      fonts = await embeddedFonts(blob);
      runs = await textRuns(blob);
    }, 30_000);

    it("starts with the name and keeps every contact whole", () => {
      expect(text.startsWith("Olena Koval")).toBe(true);
      for (const contact of [
        "olena.koval@example.com",
        "+380 67 000 00 00",
        "linkedin.com/in/olena-koval-qa",
        "github.com/okoval",
      ]) {
        expect(text).toContain(contact);
      }
    });

    it("prints every section heading as whole English words, in the template's order", () => {
      const order = catalogSectionOrder(id);
      const positions = order.map((key) => upper.indexOf(HEADING[key]));
      for (const [i, key] of order.entries()) {
        expect(positions[i], `${key} heading`).toBeGreaterThan(-1);
      }
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    });

    // Right after the employer — on its line, or on the line under it — never
    // in a column of its own that a parser reads apart from the job.
    it("keeps each job's dates right after its employer, jobs in order", () => {
      const first = text.search(/Bright Apps, Kyiv (\| )?Jan 2026 – Apr 2026/);
      const second = text.search(/Silpo, Lviv (\| )?Mar 2022 – Dec 2025/);
      expect(first).toBeGreaterThan(-1);
      expect(second).toBeGreaterThan(first);
      expect(text.indexOf("QA Intern")).toBeLessThan(first);
    });

    it("keeps a project's and a volunteering role's dates with them", () => {
      expect(text).toMatch(/Author (\| )?Sep 2025 – Nov 2025/);
      expect(text).toMatch(/Kyiv Food Bank (\| )?May 2024 – Present/);
    });

    // A date pushed to the right edge reads as a second column to many
    // parsers, even on the same baseline: it must sit next to the employer.
    it("sets the dates beside the employer, not in a column of their own", () => {
      const org = runs.find((r) => r.str.includes("Bright Apps"))!;
      const dates = runs.find((r) => r.str.includes("Jan 2026"))!;
      expect(org).toBeDefined();
      expect(dates).toBeDefined();
      const sameLine = Math.abs(org.y - dates.y) < 1;
      if (sameLine) {
        expect(dates.x - org.right).toBeLessThan(30);
      } else {
        expect(Math.abs(dates.x - org.x)).toBeLessThan(1);
        expect(org.y - dates.y).toBeGreaterThan(0);
        expect(org.y - dates.y).toBeLessThan(30);
      }
    });

    it("drops nothing the student filled in", () => {
      for (const phrase of [
        "Junior QA Engineer",
        "moving from retail operations",
        "Postman",
        "Jira",
        "Wrote 120 test cases",
        "Ran a team of six",
        "Ivan Franko National University of Lviv",
        "Economics",
        "QA Manual Course",
        "Bookstore API tests",
        "github.com/okoval/bookstore-tests",
        "Automated 40 API checks",
        "Ukrainian: Native",
        "English: B2 (Upper-intermediate)",
        "Coordinator",
        "Planned weekly deliveries",
      ]) {
        expect(text).toContain(phrase);
      }
    });

    it("fits a junior's resume on one page", () => {
      expect(pages).toBe(1);
    });

    it("embeds only fonts that parse cleanly", () => {
      for (const font of fonts) {
        expect(font).toMatch(/^(Inter|Tinos)-/);
      }
    });
  },
);
