// @vitest-environment node
// Requirement — resume builder R7 (D176, D177, owner 2026-12-10): a resume is
// written in Ukrainian or English, and the texts the builder adds itself
// follow it — section headings, months, "Present", language levels and page
// numbers — in the PDF and in the Word file alike. What the person typed is
// theirs and is never translated. A resume made before (no language) stays
// English, as every resume was (D169).
// The Ukrainian words are those Ukrainian resumes and job boards use: «Досвід
// роботи», «Освіта», «Мови», «дотепер», months whole: «лютий 2024».
// Headings are compared regardless of case: some templates print them in capitals.
import JSZip from "jszip";
import { generateResumePdfBlob } from "@/components/profile/resume-pdf/generateResumePdf";
import { generateResumeDocxBlob } from "@/components/profile/resume-docx";
import { RESUME_TEMPLATE_DEFAULTS, type ResumeLayout } from "@/models/resumeExport.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import { FONTS, installDomParser, readPdf } from "./helpers/resumeAts";

beforeAll(installDomParser);

const uk = { ...SAMPLE_RESUME, language: "uk" };
const en = { ...SAMPLE_RESUME, language: "en" };
const before = { ...SAMPLE_RESUME, language: undefined };

const pdfText = async (resume: typeof SAMPLE_RESUME, template: ResumeLayout, pageBreak = false) => {
  const settings = { ...RESUME_TEMPLATE_DEFAULTS[template], ...(pageBreak ? { fontSize: 22 } : {}) };
  const { blob } = await generateResumePdfBlob(resume, settings, FONTS);
  return (await readPdf(blob)).text.replace(/\s+/g, " ").toLowerCase();
};

const docxText = async (resume: typeof SAMPLE_RESUME, template: ResumeLayout) => {
  const { blob } = await generateResumeDocxBlob(resume, RESUME_TEMPLATE_DEFAULTS[template]);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const xml = (await zip.file("word/document.xml")!.async("string")) + (await zip.file("word/footer1.xml")?.async("string") ?? "")
    + (await Promise.all(Object.keys(zip.files).filter((n) => /footer/.test(n)).map((n) => zip.file(n)!.async("string")))).join("");
  return [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("|").toLowerCase();
};

// Sample: a job from Feb 2024 still held, English B2, a project Sep–Nov 2025.
const UK_FIXED = ["Досвід роботи", "Освіта", "Мови", "дотепер", "лютий 2024", "вересень 2025 – листопад 2025", "B2 (вище середнього)"];
const EN_FIXED = ["Experience", "Education", "Languages", "Present", "Feb 2024", "Sep 2025 – Nov 2025", "B2 (Upper-intermediate)"];

// First in the file, so a Ukrainian resume is the first document drawn: Latin
// and Cyrillic capitals share glyphs in Tinos (M/М, O/О), and react-pdf kept a
// loaded font across documents, so an English resume drawn next lost them —
// "SU ARY", "EDUCATI" — in the preview and the file alike.
it("draws an English resume whole after a Ukrainian one", async () => {
  await pdfText(uk, "harvard");
  const text = await pdfText(en, "harvard");
  for (const t of ["summary", "experience", "projects", "education", "certifications", "volunteering"]) {
    expect(text).toContain(t);
  }
}, 60_000);

// The live preview and «Download» can draw at once; each document refreshes
// the fonts, so one must not start while another is laid out, or its text
// falls back to Helvetica and loses the Cyrillic (code review of R7).
it("draws documents started together whole, Ukrainian and English", async () => {
  const texts = await Promise.all([
    pdfText(uk, "harvard"),
    pdfText(en, "harvard"),
    pdfText(uk, "professional"),
    pdfText(en, "simple"),
  ]);
  expect(texts[0]).toContain("досвід роботи");
  for (const t of [texts[0], texts[2]]) {
    expect(t).toContain("мови");
    expect(t).toContain("лютий 2024 – дотепер");
  }
  expect(texts[1]).toContain("education");
  expect(texts[1]).toContain("feb 2024 – present");
  expect(texts[3]).toContain("feb 2024 – present");
}, 60_000);

describe.each(["harvard", "junior-qa", "simple", "professional"] as const)("the %s template", (template) => {
  const catalog = template !== "simple" && template !== "professional";

  it("prints a Ukrainian resume's fixed texts in Ukrainian, in the PDF", async () => {
    const text = await pdfText(uk, template);
    for (const t of UK_FIXED) {
      // Simple and Professional print the section titles the person keeps.
      if (!catalog && (t === "Досвід роботи" || t === "Освіта")) continue;
      expect(text).toContain(t.toLowerCase());
    }
    for (const t of ["Present", "Feb 2024", "Upper-intermediate"]) expect(text).not.toContain(t.toLowerCase());
    if (catalog) for (const t of ["Experience", "Education"]) expect(text).not.toContain(t.toLowerCase());
  }, 30_000);

  it("and in the Word file", async () => {
    const text = await docxText(uk, template);
    for (const t of UK_FIXED) {
      if (!catalog && (t === "Досвід роботи" || t === "Освіта")) continue;
      expect(text).toContain(t.toLowerCase());
    }
    for (const t of ["Present", "Feb 2024", "Upper-intermediate", "Page "]) expect(text).not.toContain(t.toLowerCase());
  });

  it("keeps an English resume, and one made before languages, in English", async () => {
    for (const r of [en, before]) {
      const pdf = await pdfText(r, template);
      const word = await docxText(r, template);
      for (const t of EN_FIXED) {
        if (!catalog && (t === "Experience" || t === "Education")) continue;
        expect(pdf).toContain(t.toLowerCase());
        expect(word).toContain(t.toLowerCase());
      }
      expect(pdf).not.toContain("дотепер");
      expect(word).not.toContain("дотепер");
    }
  }, 60_000);
});

it("numbers a Ukrainian resume's pages in Ukrainian", async () => {
  const text = await pdfText(uk, "harvard", true);
  expect(text).toMatch(/сторінка 1 з \d/);
  expect(text).not.toMatch(/page \d/);
  const word = await docxText(uk, "harvard");
  expect(word).toContain("сторінка ");
  expect(word).toContain(" з ");
}, 30_000);

it("never translates what the person typed", async () => {
  const text = await pdfText(uk, "harvard");
  for (const t of ["QA Engineer", "Example Apps", "Test Automation Course"]) expect(text).toContain(t.toLowerCase());
});
