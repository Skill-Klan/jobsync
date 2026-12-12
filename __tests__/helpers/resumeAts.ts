// Shared by the ATS checks of the resume templates: a junior's resume with
// every section Job lets a student fill in, and readers that see the PDF the
// way a parser does — its text, where each run of text sits, its fonts.
import path from "path";
import { createRequire } from "module";
import { extractText, getDocumentProxy } from "unpdf";
import { SectionType } from "@/models/profile.model";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
export const FONTS = path.join(process.cwd(), "public/fonts");

// The HTML of a summary or a job is parsed with DOMParser, which node lacks.
export function installDomParser() {
  (globalThis as any).DOMParser = new JSDOM().window.DOMParser;
}

export async function readPdf(blob: Blob) {
  const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
  const { text } = await extractText(pdf, { mergePages: true });
  return { pages: pdf.numPages, text: text.replace(/\s+/g, " ").trim() };
}

export type Run = { str: string; x: number; y: number; right: number };

// Where each run of text sits on the first page, in points.
export async function textRuns(blob: Blob): Promise<Run[]> {
  const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  return (content.items as any[])
    .filter((it) => typeof it.str === "string" && it.str.trim())
    .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], right: it.transform[4] + it.width }));
}

export async function embeddedFonts(blob: Blob): Promise<string[]> {
  const raw = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  return [...new Set([...raw.matchAll(/\/BaseFont\s*\/(?:[A-Z]{6}\+)?([A-Za-z0-9-]+)/g)].map((m) => m[1]))].sort();
}

// A junior's resume: every section Job lets a student fill in, one page long.
const d = (s: string) => new Date(s);
const loc = (label: string) => ({ id: label, label, value: label }) as any;
export const resume: any = {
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
    },
    {
      sectionType: SectionType.LANGUAGE,
      sectionTitle: "Languages",
      languages: [
        { id: "l1", name: "Ukrainian", level: "native" },
        { id: "l2", name: "English", level: "B2" },
      ],
    },
    {
      sectionType: SectionType.VOLUNTEERING,
      sectionTitle: "Volunteering",
      volunteering: [
        {
          id: "v1",
          organization: "Kyiv Food Bank",
          role: "Coordinator",
          startDate: d("2024-05-01"),
          endDate: null,
          description: "Planned weekly deliveries.",
        },
      ],
    },
  ],
};

