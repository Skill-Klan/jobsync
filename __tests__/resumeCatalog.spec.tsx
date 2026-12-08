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
//   - body text is at least 10 pt, and only clean-parsing fonts are embedded.
import path from "path";
import { createRequire } from "module";
import { extractText, getDocumentProxy } from "unpdf";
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
import { SectionType } from "@/models/profile.model";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const FONTS = path.join(process.cwd(), "public/fonts");

beforeAll(() => {
  (globalThis as any).DOMParser = new JSDOM().window.DOMParser;
});

async function readPdf(blob: Blob) {
  const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
  const { text } = await extractText(pdf, { mergePages: true });
  return { pages: pdf.numPages, text: text.replace(/\s+/g, " ").trim() };
}

type Run = { str: string; x: number; y: number; right: number };

// Where each run of text sits on the first page, in points.
async function textRuns(blob: Blob): Promise<Run[]> {
  const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  return (content.items as any[])
    .filter((it) => typeof it.str === "string" && it.str.trim())
    .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], right: it.transform[4] + it.width }));
}

async function embeddedFonts(blob: Blob): Promise<string[]> {
  const raw = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  return [...new Set([...raw.matchAll(/\/BaseFont\s*\/(?:[A-Z]{6}\+)?([A-Za-z0-9-]+)/g)].map((m) => m[1]))].sort();
}

// A junior's resume: every section Job lets a student fill in, one page long.
const d = (s: string) => new Date(s);
const loc = (label: string) => ({ id: label, label, value: label }) as any;
const resume: any = {
  id: "r1",
  title: "QA resume",
  ContactInfo: {
    firstName: "Olena",
    lastName: "Koval",
    headline: "Junior QA Engineer",
    email: "olena.koval@example.com",
    phone: "+380 67 000 00 00",
    address: "Kyiv, Ukraine",
    url1: "https://linkedin.com/in/olena-koval-qa",
    url2: "https://github.com/okoval",
  },
  ResumeSections: [
    {
      sectionType: SectionType.SUMMARY,
      sectionTitle: "Summary",
      summary: { content: "<p>Junior QA engineer moving from retail operations into software testing.</p>" },
    },
    {
      sectionType: SectionType.SKILLS,
      sectionTitle: "Skills",
      skills: [
        { order: 0, category: "Testing", tagId: "t1", Tag: { label: "Test design" } },
        { order: 1, category: "Testing", tagId: "t2", Tag: { label: "Postman" } },
        { order: 2, category: "Tools", tagId: "t3", Tag: { label: "Jira" } },
      ],
    },
    {
      sectionType: SectionType.EXPERIENCE,
      sectionTitle: "Experience",
      workExperiences: [
        {
          id: "e1",
          jobTitle: { label: "QA Intern" },
          Company: { label: "Bright Apps" },
          location: loc("Kyiv"),
          startDate: d("2026-01-01"),
          endDate: d("2026-04-01"),
          description: "<ul><li>Wrote 120 test cases for the checkout flow.</li></ul>",
        },
        {
          id: "e2",
          jobTitle: { label: "Store Supervisor" },
          Company: { label: "Silpo" },
          location: loc("Lviv"),
          startDate: d("2022-03-01"),
          endDate: d("2025-12-01"),
          description: "<ul><li>Ran a team of six on the evening shift.</li></ul>",
        },
      ],
    },
    {
      sectionType: SectionType.EDUCATION,
      sectionTitle: "Education",
      educations: [
        {
          id: "ed1",
          institution: "Ivan Franko National University of Lviv",
          degree: "BSc",
          fieldOfStudy: "Economics",
          location: loc("Lviv"),
          startDate: d("2017-09-01"),
          endDate: d("2021-06-01"),
        },
      ],
    },
    {
      sectionType: SectionType.CERTIFICATION,
      sectionTitle: "Certifications",
      licenseOrCertifications: [
        { id: "c1", title: "QA Manual Course", organization: "SkillKlan", issueDate: d("2025-11-01") },
      ],
    },
  ],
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
