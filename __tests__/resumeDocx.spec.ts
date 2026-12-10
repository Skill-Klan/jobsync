import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { generateResumeDocxBlob } from "@/components/profile/resume-docx";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import {
  RESUME_LAYOUT_LABELS,
  RESUME_TEMPLATE_DEFAULTS,
  type ResumeExportSettings,
  type ResumeLayout,
} from "@/models/resumeExport.model";
import {
  CATALOG_HEADINGS,
  RESUME_CATALOG,
  catalogSectionOrder,
} from "@/models/resumeCatalog.model";
import { SectionType, type Resume } from "@/models/profile.model";

// R6 (D174, 2026-12-10): the resume as a Word file, chosen in the export
// dialog, "у стилі шаблону" — the template's typeface, headings and order, the
// person's own settings, one column, text a person can edit and a parser reads.

// jsdom's Blob has no arrayBuffer(); its FileReader reads one.
const bytes = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

type Doc = { xml: string; styles: string; rels: string; zip: JSZip; filename: string; type: string };

async function docx(
  template: ResumeLayout,
  overrides: Partial<ResumeExportSettings> = {},
  resume: Resume = SAMPLE_RESUME,
): Promise<Doc> {
  const settings = { ...RESUME_TEMPLATE_DEFAULTS[template], ...overrides };
  const { blob, filename } = await generateResumeDocxBlob(resume, settings);
  const zip = await JSZip.loadAsync(await bytes(blob));
  const read = (name: string) => zip.file(name)?.async("string") ?? Promise.resolve("");
  return {
    xml: await read("word/document.xml"),
    styles: await read("word/styles.xml"),
    rels: await read("word/_rels/document.xml.rels"),
    zip,
    filename,
    type: blob.type,
  };
}

const paragraphs = (xml: string) =>
  [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => m[0]);
const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const text = (p: string) =>
  decode([...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(""));
const texts = (xml: string) => paragraphs(xml).map(text);
const paragraphWith = (xml: string, exact: string) => {
  const p = paragraphs(xml).find((x) => text(x) === exact);
  if (!p) throw new Error(`no paragraph "${exact}" in: ${texts(xml).join(" / ")}`);
  return p;
};

// The document's own default run — Word's built-in heading styles elsewhere
// in styles.xml carry sizes and fonts of their own.
const defaultRun = (styles: string) => {
  const m = /<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/.exec(styles);
  if (!m) throw new Error("no default run properties");
  return m[0];
};

const ALL_TEMPLATES = Object.keys(RESUME_TEMPLATE_DEFAULTS) as ResumeLayout[];

describe("resume as a Word file (R6, D174)", () => {
  it("is a .docx named after the resume and its template", async () => {
    const d = await docx("harvard");
    expect(d.filename).toBe(`Sample resume - ${RESUME_LAYOUT_LABELS.harvard}.docx`);
    expect(d.type).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(d.xml).toContain("<w:body>");
  });

  it("prints the name, the headline and the contacts, the web address as a link", async () => {
    const d = await docx("junior-qa");
    const all = texts(d.xml);
    expect(all).toContain("Alex Sample");
    expect(all).toContain("Junior QA Engineer");
    const contacts = all.find((t) => t.includes("alex.sample@example.com"));
    expect(contacts).toContain("example.com/in/alex-sample");
    expect(d.rels).toContain('Target="https://example.com/in/alex-sample"');
    expect(d.xml).toContain("<w:hyperlink");
  });

  it.each(RESUME_CATALOG.map((t) => t.id))(
    "%s: every filled section, in the template's order, under its headings",
    async (id) => {
      const d = await docx(id);
      const all = texts(d.xml);
      const expected = catalogSectionOrder(id).map((k) => CATALOG_HEADINGS[k]);
      const found = expected.map((h) => all.indexOf(h));
      expect(found.every((i) => i >= 0), `missing: ${expected.filter((_, i) => found[i] < 0)}`).toBe(true);
      expect(found).toEqual([...found].sort((a, b) => a - b));
    },
  );

  it.each(["simple", "professional"] as const)(
    "%s: its own order and the section titles it prints",
    async (id) => {
      const all = texts((await docx(id)).xml);
      const expected = [
        "Summary", "Skills", "Experience", "Education", "Certifications",
        "Projects", "Volunteering", "Languages",
      ];
      const found = expected.map((h) => all.indexOf(h));
      expect(found.every((i) => i >= 0)).toBe(true);
      expect(found).toEqual([...found].sort((a, b) => a - b));
    },
  );

  it("carries every entry of the sample", async () => {
    const body = texts((await docx("junior-qa")).xml).join("\n");
    for (const s of [
      "QA Intern", "Example Apps", "Store Supervisor", "Example State University",
      "Manual QA Course", "Bookstore API tests", "Automated 40 API checks in Postman.",
      "English", "Coordinator", "Example Food Bank", "Postman", "Test design",
      "Wrote 120 test cases for a shopping app; found 45 bugs, 12 blocking the release.",
    ]) {
      expect(body).toContain(s);
    }
  });

  it("draws a heading in the template's style", async () => {
    // junior-qa: capitals over a rule.
    const qa = paragraphWith((await docx("junior-qa")).xml, "Experience");
    expect(qa).toContain("<w:caps/>");
    expect(qa).toMatch(/<w:bottom [^>]*w:val="single"/);
    // harvard: centred capitals.
    const harvard = paragraphWith((await docx("harvard")).xml, "Experience");
    expect(harvard).toContain('<w:jc w:val="center"/>');
    expect(harvard).toContain("<w:caps/>");
    // easy-reading: a plain bold heading, no capitals, no rule.
    const easy = paragraphWith((await docx("easy-reading")).xml, "Experience");
    expect(easy).toContain("<w:b/>");
    expect(easy).not.toContain("<w:caps/>");
    expect(easy).not.toContain("<w:pBdr>");
    // underline: underlined.
    expect(paragraphWith((await docx("pet-projects")).xml, "Experience")).toContain("<w:u ");
    // professional: its blue-grey accent.
    expect(paragraphWith((await docx("professional")).xml, "Experience")).toContain(
      'w:color w:val="34506E"',
    );
  });

  it("draws the template's rules: a bar down a section, a divider over it, a band over the name", async () => {
    const bar = (await docx("left-bar")).xml;
    for (const t of ["Experience", "QA Intern", "Example Apps, Kyiv | Jan 2026 – Jun 2026"]) {
      expect(paragraphWith(bar, t)).toMatch(/<w:left [^>]*w:val="single"/);
    }
    expect(paragraphWith(bar, "Alex Sample")).not.toMatch(/<w:left /);
    expect(paragraphWith((await docx("thin-dividers")).xml, "Experience")).toMatch(/<w:top [^>]*w:color="BBBBBB"/);
    expect(paragraphWith((await docx("top-line")).xml, "Alex Sample")).toMatch(/<w:top [^>]*w:sz="40"/);
    expect(paragraphWith((await docx("junior-qa")).xml, "Alex Sample")).not.toMatch(/<w:top /);
  });

  it("centres the header where the template does, and not where it does not", async () => {
    expect(paragraphWith((await docx("harvard")).xml, "Alex Sample")).toContain(
      '<w:jc w:val="center"/>',
    );
    expect(paragraphWith((await docx("junior-qa")).xml, "Alex Sample")).not.toContain(
      '<w:jc w:val="center"/>',
    );
  });

  it("puts the dates on the employer's line, or under it where the template does", async () => {
    const beside = texts((await docx("junior-qa")).xml);
    expect(beside).toContain("Example Apps, Kyiv | Jan 2026 – Jun 2026");
    const below = texts((await docx("thin-dividers")).xml);
    const i = below.indexOf("Example Apps, Kyiv");
    expect(i).toBeGreaterThanOrEqual(0);
    expect(below[i + 1]).toBe("Jan 2026 – Jun 2026");
  });

  it("uses the template's typeface and the person's own size, margins and font", async () => {
    const serif = await docx("harvard");
    expect(defaultRun(serif.styles)).toContain('w:ascii="Times New Roman"');
    const sans = await docx("junior-qa");
    expect(defaultRun(sans.styles)).toContain('w:ascii="Arial"');
    const s = RESUME_TEMPLATE_DEFAULTS["junior-qa"];
    expect(defaultRun(sans.styles)).toContain(`<w:sz w:val="${Math.round(s.fontSize * 2)}"/>`);
    expect(sans.xml).toMatch(new RegExp(`<w:pgMar[^>]*w:top="${Math.round(s.marginVertical * 20)}"`));
    expect(sans.xml).toMatch(new RegExp(`<w:pgMar[^>]*w:left="${Math.round(s.marginHorizontal * 20)}"`));
    expect(sans.xml).toMatch(/<w:pgSz[^>]*w:w="11906"[^>]*w:h="16838"/);

    const own = await docx("junior-qa", { font: "courier", fontSize: 12, marginVertical: 50 });
    expect(defaultRun(own.styles)).toContain('w:ascii="Courier New"');
    expect(defaultRun(own.styles)).toContain('<w:sz w:val="24"/>');
    expect(own.xml).toMatch(/<w:pgMar[^>]*w:top="1000"/);
  });

  it.each(ALL_TEMPLATES)("%s: one column — no tables, text boxes or columns", async (id) => {
    const { xml } = await docx(id);
    expect(xml).not.toContain("<w:tbl>");
    expect(xml).not.toContain("<w:txbxContent");
    expect(xml).not.toMatch(/<w:cols [^>]*w:num="[2-9]"/);
  });

  it("keeps the description's bold and bullets as Word formatting, not as tags", async () => {
    const resume = structuredClone(SAMPLE_RESUME) as Resume;
    const exp = resume.ResumeSections!.find((s) => s.sectionType === SectionType.EXPERIENCE)!;
    exp.workExperiences![0].description =
      "<p>Ran <strong>API</strong> checks</p><ul><li>First point</li><li>Second point</li></ul>";
    const { xml } = await docx("junior-qa", {}, resume);
    const para = paragraphWith(xml, "Ran API checks");
    const boldRun = [...para.matchAll(/<w:r>[\s\S]*?<\/w:r>/g)].map((m) => m[0]).find((r) => text(r) === "API");
    expect(boldRun).toContain("<w:b/>");
    expect(paragraphWith(xml, "First point")).toContain("<w:numPr>");
    expect(paragraphWith(xml, "Second point")).toContain("<w:numPr>");
    expect(texts(xml).join("")).not.toMatch(/<\/?(p|strong|ul|li)>/);
  });

  it("numbers pages only when the setting asks", async () => {
    const footers = async (on: boolean) => {
      const { zip } = await docx("junior-qa", { showPageNumbers: on });
      const names = Object.keys(zip.files).filter((n) => /word\/footer\d*\.xml$/.test(n));
      const xml = (await Promise.all(names.map((n) => zip.file(n)!.async("string")))).join("");
      return xml;
    };
    expect(await footers(true)).toMatch(/PAGE/);
    expect(await footers(false)).not.toMatch(/PAGE/);
  });
});
