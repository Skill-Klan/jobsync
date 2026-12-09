// @vitest-environment node
// Requirement — resume builder R3, owner 2026-12-09: «треба додати превʼю щоб
// вигляд резюме можна було подивитись не заповнюючи своїми данними і вибрати
// шаблон який подобається». The gallery draws every template on one sample
// resume, so:
//   - the sample is plainly made up: no real person, no reachable contact —
//     e-mail and links on the reserved example.com, a phone of zeros;
//   - it is full: every section a student can fill in has something in it, so
//     a template shows the whole of its layout, not half a page;
//   - every template the builder offers draws it, and the page shows it.
import path from "path";
import { createRequire } from "module";
import { extractText, getDocumentProxy } from "unpdf";
import { generateResumePdfBlob } from "@/components/profile/resume-pdf/generateResumePdf";
import { canExportResume } from "@/components/profile/resume-container/useResumePdfExport";
import { RESUME_TEMPLATE_DEFAULTS, type ResumeLayout } from "@/models/resumeExport.model";
import { SectionType } from "@/models/profile.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const FONTS = path.join(process.cwd(), "public/fonts");

beforeAll(() => {
  (globalThis as any).DOMParser = new JSDOM().window.DOMParser;
});

const contact = SAMPLE_RESUME.ContactInfo!;
const sections = SAMPLE_RESUME.ResumeSections ?? [];
const section = (type: SectionType) => sections.find((s) => s.sectionType === type);

describe("the sample resume the template gallery draws", () => {
  it("is plainly made up: no reachable e-mail, link or phone", () => {
    expect(contact.email).toMatch(/@example\.com$/);
    for (const url of [contact.url1, contact.url2]) {
      expect(url).toMatch(/^https:\/\/([a-z0-9-]+\.)?example\.com(\/|$)/);
    }
    expect(contact.phone!.replace(/\D/g, "")).toMatch(/^380(0)+$/);
    const anyUrl = JSON.stringify(SAMPLE_RESUME).match(/https?:\/\/[^"\s<]+/g) ?? [];
    for (const url of anyUrl) {
      expect(url).toMatch(/^https:\/\/([a-z0-9-]+\.)?example\.com(\/|$)/);
    }
  });

  it("fills every section a student can fill in", () => {
    expect(contact.firstName && contact.lastName && contact.headline).toBeTruthy();
    expect(section(SectionType.SUMMARY)?.summary?.content).toBeTruthy();
    expect(section(SectionType.SKILLS)?.skills?.length).toBeGreaterThanOrEqual(5);
    expect(section(SectionType.EXPERIENCE)?.workExperiences?.length).toBeGreaterThanOrEqual(2);
    expect(section(SectionType.EDUCATION)?.educations?.length).toBeGreaterThanOrEqual(1);
    expect(section(SectionType.CERTIFICATION)?.licenseOrCertifications?.length).toBeGreaterThanOrEqual(1);
    expect(section(SectionType.PROJECT)?.projects?.length).toBeGreaterThanOrEqual(1);
    expect(section(SectionType.LANGUAGE)?.languages?.length).toBeGreaterThanOrEqual(1);
    expect(section(SectionType.VOLUNTEERING)?.volunteering?.length).toBeGreaterThanOrEqual(1);
    expect(canExportResume(SAMPLE_RESUME)).toBe(true);
  });
});

const ALL_TEMPLATES = Object.keys(RESUME_TEMPLATE_DEFAULTS) as ResumeLayout[];

describe.each(ALL_TEMPLATES)("template %s, drawn on the sample", (id) => {
  it("shows the sample's name, role and contacts", async () => {
    const { blob } = await generateResumePdfBlob(SAMPLE_RESUME, RESUME_TEMPLATE_DEFAULTS[id], FONTS);
    const pdf = await getDocumentProxy(new Uint8Array(await blob.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    // A junior's resume is one page (plan §5, rule 8), so the sample shows a
    // template as a student's resume will look — not a heading left alone at
    // the foot of the page.
    expect(pdf.numPages).toBe(1);
    // Case is the template's own style: some set the role in capitals.
    const flat = text.replace(/\s+/g, " ").toLowerCase();
    const has = (s: string) => expect(flat).toContain(s.toLowerCase());
    has(`${contact.firstName} ${contact.lastName}`);
    has(contact.headline);
    has(contact.email!);
    const job = section(SectionType.EXPERIENCE)!.workExperiences![0];
    has(job.jobTitle.label);
  }, 30_000);
});
