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

// A style's own XML, looked up by its id.
const style = (styles: string, id: string) =>
  new RegExp(`<w:style [^>]*w:styleId="${id}"[^>]*>[\\s\\S]*?</w:style>`).exec(styles)?.[0] ?? "";
// How a paragraph looks: its own formatting and its style's, as Word draws it.
const look = (d: Doc, exact: string) => {
  const p = paragraphWith(d.xml, exact);
  const id = /<w:pStyle w:val="([^"]+)"\/>/.exec(p)?.[1];
  return p + (id ? style(d.styles, id) : "");
};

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
    expect(all).toContain("QA Engineer");
    const contacts = all.find((t) => t.includes("alex.sample@example.com"));
    expect(contacts).toContain("example.com/in/alex-sample");
    expect(d.rels).toContain('Target="https://example.com/in/alex-sample"');
    expect(d.xml).toContain("<w:hyperlink");
  });

  // Written out by hand from each template's spec and the rule that a
  // template drops nothing the student filled (resumeCatalog.model): a missing
  // summary goes first; missing experience, education, skills, certifications
  // and then projects, volunteering, languages go last. Not computed with
  // catalogSectionOrder, which is what draws them.
  it.each([
    ["harvard", ["Summary", "Experience", "Projects", "Education", "Skills", "Languages", "Certifications", "Volunteering"]],
    ["junior-qa", ["Summary", "Skills", "Experience", "Projects", "Education", "Courses and Certificates", "Languages", "Volunteering"]],
    ["qualifications", ["Summary of Qualifications", "Experience", "Projects", "Education", "Skills", "Certifications", "Volunteering", "Languages"]],
    ["student", ["Summary", "Education", "Experience", "Volunteering", "Skills", "Languages", "Certifications", "Projects"]],
    ["first-role", ["Summary", "Education", "Projects", "Volunteering", "Experience", "Skills", "Certifications", "Languages"]],
    ["profile", ["Profile", "Experience", "Projects", "Education", "Skills", "Languages", "Certifications", "Volunteering"]],
  ] as const)("%s: every filled section, in the template's order, under its headings", async (id, expected) => {
    const d = await docx(id);
    const headings = paragraphs(d.xml).filter((p) => p.includes('<w:pStyle w:val="Heading1"/>')).map(text);
    expect(headings).toEqual(expected);
  });

  it.each(RESUME_CATALOG.map((t) => t.id))("%s: all eight sections the sample fills", async (id) => {
    const d = await docx(id);
    const headings = paragraphs(d.xml).filter((p) => p.includes('<w:pStyle w:val="Heading1"/>')).map(text);
    expect(new Set(headings).size).toBe(8);
  });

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
      "QA Engineer", "Example Apps", "Example Soft", "Example State University",
      "Test Automation Course", "Bookstore API tests", "Automated 40 API checks in Postman.",
      "English", "Coordinator", "Example Food Bank", "Postman", "Test design",
      "Owned testing of a shopping app: 300 test cases, escaped bugs down by 40%.",
    ]) {
      expect(body).toContain(s);
    }
  });

  it("draws a heading in the template's style", async () => {
    // junior-qa: capitals over a rule.
    const qa = look(await docx("junior-qa"), "Experience");
    expect(qa).toContain("<w:caps/>");
    expect(qa).toMatch(/<w:bottom [^>]*w:val="single"/);
    // harvard: centred capitals.
    const harvard = look(await docx("harvard"), "Experience");
    expect(harvard).toContain('<w:jc w:val="center"/>');
    expect(harvard).toContain("<w:caps/>");
    // easy-reading: a plain bold heading, no capitals, no rule.
    const easy = look(await docx("easy-reading"), "Experience");
    expect(easy).toContain("<w:b/>");
    expect(easy).not.toContain("<w:caps/>");
    expect(easy).not.toContain("<w:pBdr>");
    // underline: underlined.
    expect(look(await docx("pet-projects"), "Experience")).toContain("<w:u ");
    // professional: its blue-grey accent.
    expect(look(await docx("professional"), "Experience")).toContain(
      'w:color w:val="34506E"',
    );
  });

  it("draws the template's rules: a bar down a section, a divider over it, a band over the name", async () => {
    const bar = (await docx("left-bar")).xml;
    for (const t of ["Experience", "Bookstore API tests", "Example Apps, Kyiv | Feb 2024 – Present"]) {
      expect(paragraphWith(bar, t)).toMatch(/<w:left [^>]*w:val="single"/);
    }
    expect(paragraphWith(bar, "Alex Sample")).not.toMatch(/<w:left /);
    expect(look(await docx("thin-dividers"), "Experience")).toMatch(/<w:top [^>]*w:color="BBBBBB"/);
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
    expect(beside).toContain("Example Apps, Kyiv | Feb 2024 – Present");
    const below = texts((await docx("thin-dividers")).xml);
    const i = below.indexOf("Example Apps, Kyiv");
    expect(i).toBeGreaterThanOrEqual(0);
    expect(below[i + 1]).toBe("Feb 2024 – Present");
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

// --- review fixes (retro review of R6) ---

const withDescription = (html: string, template: ResumeLayout = "junior-qa") => {
  const resume = structuredClone(SAMPLE_RESUME) as Resume;
  const exp = resume.ResumeSections!.find((s) => s.sectionType === SectionType.EXPERIENCE)!;
  exp.workExperiences![0].description = html;
  return docx(template, {}, resume);
};

// The list a paragraph is in: its level's number format and the list's id.
async function listOf(d: Doc, p: string) {
  const numId = /<w:numId w:val="(\d+)"\/>/.exec(p)?.[1];
  const ilvl = /<w:ilvl w:val="(\d+)"\/>/.exec(p)?.[1];
  if (!numId || !ilvl) return null;
  const numbering = (await d.zip.file("word/numbering.xml")?.async("string")) ?? "";
  const num = new RegExp(`<w:num w:numId="${numId}"[^>]*>[\\s\\S]*?</w:num>`).exec(numbering)?.[0] ?? "";
  const abstractId = /<w:abstractNumId w:val="(\d+)"\/>/.exec(num)?.[1];
  const abstract =
    new RegExp(`<w:abstractNum [^>]*w:abstractNumId="${abstractId}"[^>]*>[\\s\\S]*?</w:abstractNum>`).exec(numbering)?.[0] ?? "";
  const lvl = new RegExp(`<w:lvl w:ilvl="${ilvl}"[^>]*>[\\s\\S]*?</w:lvl>`).exec(abstract)?.[0] ?? "";
  return {
    numId,
    level: Number(ilvl),
    format: /<w:numFmt w:val="([^"]+)"\/>/.exec(lvl)?.[1],
    text: /<w:lvlText w:val="([^"]*)"\/>/.exec(lvl)?.[1],
    indent: Number(/<w:ind [^>]*w:left="(\d+)"/.exec(lvl)?.[1] ?? 0),
  };
}

describe("Word file: lists (retro review of R6)", () => {
  it("numbers an ordered list 1., 2. as the PDF does, not with bullets", async () => {
    const d = await withDescription("<ol><li>Plan tests</li><li>Run tests</li></ol>");
    const first = await listOf(d, paragraphWith(d.xml, "Plan tests"));
    const second = await listOf(d, paragraphWith(d.xml, "Run tests"));
    expect(first).toMatchObject({ format: "decimal", text: "%1.", level: 0 });
    expect(second?.numId).toBe(first?.numId);
  });

  it("starts a second ordered list from 1 again", async () => {
    const d = await withDescription("<ol><li>One</li></ol><p>Then</p><ol><li>Again</li></ol>");
    const a = await listOf(d, paragraphWith(d.xml, "One"));
    const b = await listOf(d, paragraphWith(d.xml, "Again"));
    expect(b?.format).toBe("decimal");
    expect(b?.numId).not.toBe(a?.numId);
  });

  it("keeps a bullet list bulleted", async () => {
    const d = await withDescription("<ul><li>Bullet item</li></ul>");
    expect(await listOf(d, paragraphWith(d.xml, "Bullet item"))).toMatchObject({ format: "bullet", level: 0 });
  });

  it("keeps nested lists nested: a deeper level, indented further", async () => {
    const d = await withDescription(
      "<ul><li><p>Outer</p><ul><li><p>Inner</p><ol><li><p>Innermost</p></li></ol></li></ul></li></ul>",
    );
    const outer = await listOf(d, paragraphWith(d.xml, "Outer"));
    const inner = await listOf(d, paragraphWith(d.xml, "Inner"));
    const deepest = await listOf(d, paragraphWith(d.xml, "Innermost"));
    expect(outer).toMatchObject({ level: 0, format: "bullet" });
    expect(inner).toMatchObject({ level: 1, format: "bullet" });
    expect(deepest).toMatchObject({ level: 2, format: "decimal", text: "%3." });
    expect(inner!.indent).toBeGreaterThan(outer!.indent);
    expect(deepest!.indent).toBeGreaterThan(inner!.indent);
  });
});

describe("Word file: links and empty fields (retro review of R6)", () => {
  const withLinks = (projectUrl: string, credentialUrl: string) => {
    const resume = structuredClone(SAMPLE_RESUME) as Resume;
    const find = (t: SectionType) => resume.ResumeSections!.find((s) => s.sectionType === t)!;
    find(SectionType.PROJECT).projects![0].url = projectUrl;
    find(SectionType.CERTIFICATION).licenseOrCertifications![0].credentialUrl = credentialUrl;
    return resume;
  };

  it("makes an address typed without https:// a working link, and shows it as typed", async () => {
    const d = await docx("junior-qa", {}, withLinks("github.com/alex/bookstore", "www.example.com/cert/1"));
    expect(d.rels).toContain('Target="https://github.com/alex/bookstore"');
    expect(d.rels).toContain('Target="https://www.example.com/cert/1"');
    expect(d.rels).not.toContain('Target="github.com');
    expect(texts(d.xml)).toContain("github.com/alex/bookstore");
  });

  it("leaves an address with its own scheme as it is", async () => {
    const d = await docx("junior-qa", {}, withLinks("http://example.com/p", "mailto:cert@example.com"));
    expect(d.rels).toContain('Target="http://example.com/p"');
    expect(d.rels).toContain('Target="mailto:cert@example.com"');
    expect(d.rels).not.toContain("https://mailto");
  });

  const undated = () => {
    const resume = structuredClone(SAMPLE_RESUME) as Resume;
    const cert = resume.ResumeSections!.find((s) => s.sectionType === SectionType.CERTIFICATION)!
      .licenseOrCertifications![0];
    cert.issueDate = undefined as unknown as Date;
    cert.expirationDate = undefined;
    return resume;
  };

  it("prints the issuer of an undated certificate without a dangling separator", async () => {
    const all = texts((await docx("junior-qa", {}, undated())).xml);
    expect(all).toContain("Example Academy");
    expect(all.some((t) => /Example Academy\s*\|/.test(t))).toBe(false);
  });

  it("leaves no empty line where the dates would go, in a dates-below template", async () => {
    const all = texts((await docx("thin-dividers", {}, undated())).xml);
    const i = all.indexOf("Example Academy");
    expect(i).toBeGreaterThan(0);
    expect(all[i + 1]).not.toBe("");
  });
});

describe("Word file: named styles (retro review of R6)", () => {
  it.each(ALL_TEMPLATES)("%s: section headings are Heading 1, which Word's navigation lists", async (id) => {
    const d = await docx(id);
    const heading = paragraphWith(d.xml, id === "simple" || id === "professional" ? "Experience" : CATALOG_HEADINGS.experience);
    expect(heading).toContain('<w:pStyle w:val="Heading1"/>');
    expect(style(d.styles, "Heading1")).toMatch(/<w:name w:val="heading 1"\/>/i);
    expect(style(d.styles, "Heading1")).toContain('<w:outlineLvl w:val="0"/>');
    // The look sits in the style, so changing the style changes every heading.
    // Its text runs, that is: the tab drawing a side rule has a look of its own.
    const runs = [...heading.matchAll(/<w:r>[\s\S]*?<\/w:r>/g)].map((m) => m[0]).filter((r) => /<w:t[ >]/.test(r));
    for (const r of runs) {
      expect(r).not.toContain("<w:caps/>");
      expect(r).not.toContain("<w:sz ");
      expect(r).not.toContain("<w:color ");
    }
  });

  it("body text is Normal, in the template's typeface", async () => {
    const d = await docx("harvard");
    const normal = style(d.styles, "Normal");
    expect(normal).toContain('w:ascii="Times New Roman"');
    expect(paragraphWith(d.xml, "Example Apps, Kyiv | Feb 2024 – Present")).not.toContain("<w:pStyle");
  });

  it("only section titles are headings", async () => {
    const d = await docx("junior-qa");
    const headings = paragraphs(d.xml).filter((p) => p.includes('<w:pStyle w:val="Heading1"/>')).map(text);
    expect(headings).toEqual(
      catalogSectionOrder("junior-qa")
        .map((k) => CATALOG_HEADINGS[k])
        .filter((h) => texts(d.xml).includes(h)),
    );
  });
});

// The rules the PDF draws as shapes beside or under a heading, the closest Word
// comes (generateResumeDocx's header comment says why not exactly).
describe("Word file: rules beside and under headings (retro review of R6)", () => {
  const contentWidth = (template: ResumeLayout) =>
    11906 - 2 * Math.round(RESUME_TEMPLATE_DEFAULTS[template].marginHorizontal * 20);

  it.each(["junior-ba", "engineering", "professional"] as const)(
    "%s: a rule beside the heading to the margin, not a full-width rule under it",
    async (id) => {
      const d = await docx(id);
      const heading = look(d, "Experience");
      expect(paragraphWith(d.xml, "Experience")).toContain("<w:tab/>");
      expect(heading).toMatch(new RegExp(`<w:tab w:val="right" w:pos="${contentWidth(id)}" w:leader="underscore"/>|<w:tab [^>]*w:val="right"[^>]*w:leader="underscore"[^>]*w:pos="${contentWidth(id)}"`));
      expect(heading).not.toMatch(/<w:bottom /);
    },
  );

  // Second review: an empty 1 pt paragraph under the heading was a trap — the
  // cursor lands in it and typed text is near invisible; Google Docs stretches
  // it to a full line. Word has no sound way to draw a short stroke, so the
  // Word file goes without one (a deliberate difference, see resumeDocxParity).
  it.each(["harvard", "calm-weight"] as const)("%s: no stroke paragraph under the heading", async (id) => {
    const d = await docx(id);
    expect(d.xml).not.toContain("HeadingRule");
    expect(d.styles).not.toContain("HeadingRule");
    const all = paragraphs(d.xml);
    const i = all.findIndex((p) => text(p) === "Experience");
    expect(text(all[i + 1])).not.toBe("");
  });

  it.each([["junior-ba", "111111"], ["professional", "34506E"]] as const)(
    "%s: the tab that draws the side rule is a run of its own, not bold, in the rule's colour",
    async (id, color) => {
      const d = await docx(id);
      const tabRun = [...paragraphWith(d.xml, "Experience").matchAll(/<w:r>[\s\S]*?<\/w:r>/g)]
        .map((m) => m[0])
        .find((r) => r.includes("<w:tab/>"));
      expect(tabRun).toBeDefined();
      expect(tabRun).not.toMatch(/<w:t[ >]/);
      expect(tabRun).toMatch(/<w:b w:val="(false|0)"\/>/);
      expect(tabRun).toContain(`<w:color w:val="${color}"/>`);
    },
  );

  it("a template without a stroke has no stroke paragraphs", async () => {
    const d = await docx("junior-qa");
    expect(d.xml).not.toContain("HeadingRule");
  });
});

describe("Word file: characters XML reserves (retro review of R6)", () => {
  it("keeps & < > \" in what the person typed as text, and the file stays valid XML", async () => {
    const resume = structuredClone(SAMPLE_RESUME) as Resume;
    const exp = resume.ResumeSections!.find((s) => s.sectionType === SectionType.EXPERIENCE)!;
    exp.workExperiences![0].jobTitle = { ...exp.workExperiences![0].jobTitle, label: "R&D <QA> Lead" };
    exp.workExperiences![0].description = '<p>Cut "flaky" tests &amp; kept 5 &gt; 3 &lt;3</p>';
    const d = await docx("junior-qa", {}, resume);
    expect(d.xml).toContain("R&amp;D &lt;QA&gt; Lead");
    expect(texts(d.xml)).toContain("R&D <QA> Lead");
    expect(texts(d.xml)).toContain('Cut "flaky" tests & kept 5 > 3 <3');
    const parsed = new DOMParser().parseFromString(d.xml, "application/xml");
    expect(parsed.getElementsByTagName("parsererror")).toHaveLength(0);
  });
});

describe("Word file: second review of the fixes", () => {
  it("spells in the resume's language", async () => {
    const uk = await docx("junior-qa", {}, { ...SAMPLE_RESUME, language: "uk" } as Resume);
    expect(style(uk.styles, "Normal")).toContain('<w:lang w:val="uk-UA"/>');
    const en = await docx("junior-qa", {}, { ...SAMPLE_RESUME, language: "en" } as Resume);
    expect(style(en.styles, "Normal")).toContain('<w:lang w:val="en-US"/>');
    const before = await docx("junior-qa", {}, { ...SAMPLE_RESUME, language: undefined } as Resume);
    expect(style(before.styles, "Normal")).toContain('<w:lang w:val="en-US"/>');
  });

  it("marks nested bullets •, ◦, ▪ by depth, then again", async () => {
    const d = await withDescription(
      "<ul><li><p>L0</p><ul><li><p>L1</p><ul><li><p>L2</p><ul><li><p>L3</p></li></ul></li></ul></li></ul></li></ul>",
    );
    const marks = await Promise.all(["L0", "L1", "L2", "L3"].map(async (t) => (await listOf(d, paragraphWith(d.xml, t)))?.text));
    expect(marks).toEqual(["•", "◦", "▪", "•"]);
  });

  it("sets a big summary at the PDF's size and line height (comeback)", async () => {
    const s = RESUME_TEMPLATE_DEFAULTS.comeback;
    const d = await docx("comeback");
    const p = paragraphs(d.xml).find((x) => text(x).startsWith("QA engineer with three years"))!;
    expect(p).toContain(`<w:sz w:val="${Math.round(s.fontSize * 1.18 * 2)}"/>`);
    expect(p).toMatch(/<w:spacing [^>]*w:line="360"/);
  });

  it("Professional: 6 pt under a heading at any font size, as its PDF", async () => {
    const d = await docx("professional", { fontSize: 13 });
    expect(style(d.styles, "Heading1")).toMatch(/<w:spacing [^>]*w:after="120"/);
  });

  it("Simple: the rule 3 pt under the heading text, 6 pt over the content, as its PDF", async () => {
    const d = await docx("simple", { fontSize: 13 });
    const h = style(d.styles, "Heading1");
    expect(h).toMatch(/<w:bottom [^>]*w:space="3"/);
    expect(h).toMatch(/<w:spacing [^>]*w:after="120"/);
  });

  it("numbers pages in the template's grey", async () => {
    const footer = async (id: ResumeLayout) => {
      const { zip } = await docx(id, { showPageNumbers: true });
      const names = Object.keys(zip.files).filter((n) => /word\/footer\d*\.xml$/.test(n));
      return (await Promise.all(names.map((n) => zip.file(n)!.async("string")))).join("");
    };
    expect(await footer("professional")).toContain('<w:color w:val="555555"/>');
    expect(await footer("junior-qa")).toContain('<w:color w:val="444444"/>');
  });
});

