// @vitest-environment node
// Requirement — R1 (owner 2026-12-09): what a student writes in projects,
// languages and volunteering is never dropped:
//   · the Simple and Professional templates print it too (the catalog
//     templates are checked in resumeCatalog.spec), with English headings and
//     levels (D37, D169), read back from the real PDF;
//   · the AI resume review and the automation match read it as part of the resume.
import path from "path";
import { createRequire } from "module";
import { extractText, getDocumentProxy } from "unpdf";
import { generateResumePdfBlob } from "@/components/profile/resume-pdf/generateResumePdf";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";
import { SectionType } from "@/models/profile.model";
import { convertResumeToText } from "@/lib/ai/tools/preprocessing";
import { convertResumeForMatch } from "@/lib/scraper/automation-run/resumeText";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const FONTS = path.join(process.cwd(), "public/fonts");

beforeAll(() => {
  (globalThis as any).DOMParser = new JSDOM().window.DOMParser;
});

const d = (s: string) => new Date(s);
const resume: any = {
  id: "r1",
  title: "QA resume",
  ContactInfo: { firstName: "Olena", lastName: "Koval", headline: "Junior QA", email: "o@example.com", phone: "+380 67 000 00 00" },
  ResumeSections: [
    {
      sectionType: SectionType.SUMMARY,
      sectionTitle: "Summary",
      summary: { content: "<p>Junior QA engineer.</p>" },
      workExperiences: [], educations: [], licenseOrCertifications: [], skills: [],
    },
    {
      sectionType: SectionType.PROJECT,
      sectionTitle: "Projects",
      projects: [
        {
          id: "p1",
          name: "Bookstore API tests",
          role: "Author",
          url: "https://github.com/okoval/bookstore-tests",
          startDate: d("2025-09-01"),
          endDate: d("2025-11-01"),
          description: "- Automated 40 API checks in Postman.",
        },
      ],
      workExperiences: [], educations: [], licenseOrCertifications: [], skills: [],
    },
    {
      sectionType: SectionType.LANGUAGE,
      sectionTitle: "Languages",
      languages: [
        { id: "l1", name: "Ukrainian", level: "native" },
        { id: "l2", name: "English", level: "B2" },
      ],
      workExperiences: [], educations: [], licenseOrCertifications: [], skills: [],
    },
    {
      sectionType: SectionType.VOLUNTEERING,
      sectionTitle: "Volunteering",
      volunteering: [
        { id: "v1", organization: "Kyiv Food Bank", role: "Coordinator", startDate: d("2024-05-01"), endDate: null, description: "Planned weekly deliveries." },
      ],
      workExperiences: [], educations: [], licenseOrCertifications: [], skills: [],
    },
  ],
};

const EVERYTHING = [
  "Bookstore API tests",
  "Author",
  "Sep 2025 – Nov 2025",
  "github.com/okoval/bookstore-tests",
  "Automated 40 API checks",
  "Ukrainian: Native",
  "English: B2 (Upper-intermediate)",
  "Coordinator",
  "Kyiv Food Bank",
  "May 2024 – Present",
  "Planned weekly deliveries",
];

describe.each(["simple", "professional"] as const)("the %s template", (template) => {
  let text = "";
  beforeAll(async () => {
    const { blob } = await generateResumePdfBlob(resume, RESUME_TEMPLATE_DEFAULTS[template], FONTS);
    const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
    text = (await extractText(pdf, { mergePages: true })).text.replace(/\s+/g, " ");
  }, 30_000);

  it("prints every project, volunteering and language entry", () => {
    for (const phrase of EVERYTHING) expect(text).toContain(phrase);
  });

  // Professional letter-spaces every heading ("P R O J E C T S") — a known
  // ATS flaw of that older template, left for stage R4; the headings are
  // checked as whole words on Simple only.
  it.runIf(template === "simple")("heads them Projects, Volunteering, Languages, in that order", () => {
    const upper = text.toUpperCase();
    const at = ["PROJECTS", "VOLUNTEERING", "LANGUAGES"].map((h) => upper.indexOf(h));
    expect(at.every((i) => i > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

// A bullet the student typed as "- " prints like the template's other bullets.
// A heading is never the last thing on a page with its first entry on the next:
// checked over resumes of many lengths, so some put a heading near a page foot.
describe.each(["simple", "professional"] as const)("the %s template, layout", (template) => {
  const pages = async (r: any) => {
    const { blob } = await generateResumePdfBlob(r, RESUME_TEMPLATE_DEFAULTS[template], FONTS);
    const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
    return ((await extractText(pdf, { mergePages: false })).text as string[]).map((t) => t.replace(/\s+/g, " "));
  };

  it("prints a typed '- ' as a bullet", async () => {
    const text = (await pages(resume)).join(" ");
    expect(text).toContain("• Automated 40 API checks");
    expect(text).not.toContain("- Automated");
  }, 30_000);

  it("keeps each heading on the page of its first entry", async () => {
    const firstEntry: Record<string, string> = { "P R O J E C T S|PROJECTS": "Bookstore API tests", "VO L U N T E E R I N G|VOLUNTEERING": "Coordinator", "L A N G U AG E S|LANGUAGES": "Ukrainian: Native" };
    let pageBreaks = 0;
    for (let n = 0; n <= 40; n += 2) {
      const padded = {
        ...resume,
        ResumeSections: resume.ResumeSections.map((sec: any) =>
          sec.sectionType === SectionType.SUMMARY
            ? { ...sec, summary: { content: Array.from({ length: n }, (_, i) => `<p>Line ${i} of a long summary.</p>`).join("") } }
            : sec,
        ),
      };
      const texts = await pages(padded);
      if (texts.length > 1) pageBreaks++;
      for (const [headings, entry] of Object.entries(firstEntry)) {
        const page = texts.findIndex((t) => headings.split("|").some((h) => t.toUpperCase().includes(h)));
        expect(page, `${headings} with ${n} lines`).toBeGreaterThan(-1);
        expect(texts[page], `${headings} alone at the foot of page ${page + 1}, ${n} lines`).toContain(entry);
      }
    }
    expect(pageBreaks).toBeGreaterThan(3); // the range did push the extras across a page break
  }, 120_000);
});

describe("the text the AI reads", () => {
  it.each([
    ["resume review", () => convertResumeToText(resume)],
    ["automation match", () => convertResumeForMatch(resume)],
  ])("%s includes every R1 entry", async (_, read) => {
    const text = await read();
    for (const heading of ["## PROJECTS", "## LANGUAGES", "## VOLUNTEERING"]) expect(text).toContain(heading);
    for (const phrase of ["Bookstore API tests", "Role: Author", "English: B2", "Ukrainian: Native", "Kyiv Food Bank", "Coordinator", "Planned weekly deliveries"]) {
      expect(text).toContain(phrase);
    }
  });
});
