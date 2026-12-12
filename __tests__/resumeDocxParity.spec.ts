// @vitest-environment node
// Retro review of R6 (D174: Word "у стилі вибраного шаблону"): the Word file
// must look like the template's PDF. Each check reads the PDF's own stylesheet
// or the PDF's printed text — not the table the Word file is built from — so a
// number changed on one side only, or a section one renderer skips, fails here.
import JSZip from "jszip";
import { describe, expect, it, beforeAll } from "vitest";
import { generateResumeDocxBlob } from "@/components/profile/resume-docx";
import { docxLook, points } from "@/components/profile/resume-docx/docxLook";
import { generateResumePdfBlob } from "@/components/profile/resume-pdf/generateResumePdf";
import { buildCatalogStyles } from "@/components/profile/resume-pdf/styles/catalog.styles";
import { buildProfessionalStyles } from "@/components/profile/resume-pdf/styles/professional.styles";
import { buildSimpleStyles } from "@/components/profile/resume-pdf/styles/simple.styles";
import { RESUME_CATALOG, catalogTemplate } from "@/models/resumeCatalog.model";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import { SectionType, type Resume, type ResumeSection } from "@/models/profile.model";
import { FONTS, installDomParser, readPdf } from "./helpers/resumeAts";

beforeAll(installDomParser);

type Style = Record<string, unknown>;
const hex = (c: unknown) => (typeof c === "string" ? c.replace("#", "").toUpperCase() : undefined);
const close = (a: number | undefined, b: unknown) => expect(a ?? 0).toBeCloseTo(Number(b ?? 0), 5);

// A font size the defaults do not use, so a size that only matches at the
// default would show.
const FS = 12.5;

describe("Word look = PDF look, catalog templates", () => {
  it.each(RESUME_CATALOG.map((t) => t.id))("%s", (id) => {
    const spec = catalogTemplate(id);
    const settings = { ...RESUME_TEMPLATE_DEFAULTS[id], fontSize: FS };
    const pdf = buildCatalogStyles(settings, spec).styles as unknown as Record<string, Style>;
    const word = docxLook(id, SAMPLE_RESUME);
    const h = pdf.heading;

    // Heading
    close(FS * word.heading.scale, h.fontSize);
    expect(word.heading.caps).toBe(h.textTransform === "uppercase");
    if (word.heading.caps) close(FS * (word.heading.tracking ?? 0), h.letterSpacing);
    expect(word.heading.color).toBe(hex(h.color));
    expect(Boolean(word.heading.center)).toBe(h.textAlign === "center");
    expect(Boolean(word.heading.underline)).toBe(h.textDecoration === "underline");
    expect(word.heading.below?.width).toBe(h.borderBottomWidth);
    expect(word.heading.below?.color).toBe(hex(h.borderBottomColor));
    expect(word.heading.above?.width).toBe(h.borderTopWidth);

    // The rule drawn beside or under the heading (CatalogTemplate's Heading).
    if (spec.heading === "side-rule") {
      expect(word.heading.shape).toMatchObject({ kind: "side", rule: { width: pdf.sideRule.borderBottomWidth } });
      close(points(word.headingAfter, FS), pdf.sideRuleRow.marginBottom);
    } else if (spec.heading === "center-short" || spec.heading === "short-left") {
      // A deliberate difference: Word has no sound way to draw the PDF's short
      // stroke (an empty paragraph was a trap for the cursor), so the Word
      // file goes without it and keeps the stroke's space instead.
      const stroke = spec.heading === "center-short" ? pdf.shortRuleCenter : pdf.shortRuleLeft;
      expect(word.heading.shape).toBeUndefined();
      close(points(word.headingAfter, FS), Number(stroke.marginTop) + Number(stroke.marginBottom));
    } else {
      expect(word.heading.shape).toBeUndefined();
      close(points(word.headingAfter, FS), h.marginBottom);
    }
    close(FS * word.summaryScale, spec.bigSummary ? pdf.summary.fontSize : FS);
    expect(word.summaryLineHeight).toBe(pdf.summary.lineHeight);

    // Header
    close(FS * word.header.nameScale, pdf.name.fontSize);
    close(FS * word.header.headlineScale, pdf.headline.fontSize);
    expect(word.header.headlineColor).toBe(hex(pdf.headline.color));
    close(FS * word.header.contactsScale, pdf.contacts.fontSize);
    expect(word.header.contactsColor).toBe(hex(pdf.contacts.color));
    expect(word.header.separatorColor).toBe(hex(pdf.contactSep.color));
    expect(word.header.below?.width).toBe(pdf.header.borderBottomWidth);
    expect(word.header.contactsAbove?.width).toBe(pdf.contacts.borderTopWidth);
    close(points(word.header.headlineBefore, FS), pdf.headline.marginTop);
    close(points(word.header.contactsBefore, FS), pdf.contacts.marginTop);
    close(points(word.header.after, FS), pdf.header.marginBottom);
    expect(word.pageNumber.color).toBe(hex(pdf.pageNumber.color));
    expect(FS * word.pageNumber.scale).toBeCloseTo(Number(pdf.pageNumber.fontSize), 1);
    // The band across the top becomes the rule over the name.
    expect(word.header.above?.width).toBe(spec.topBand ? pdf.topBand.height : pdf.header.borderTopWidth);

    // Section rules, lists, body colour
    expect(word.leftBar?.width).toBe(pdf.section.borderLeftWidth);
    expect(word.divider?.width).toBe(pdf.section.borderTopWidth);
    expect(word.divider?.color).toBe(hex(pdf.section.borderTopColor));
    close(FS * word.list.indent, pdf.bullet.width);
    expect(word.ink).toBe(hex(pdf.page.color));
  });
});

describe("Word look = PDF look, the original sheets", () => {
  it("professional", () => {
    // At another size too: its spacing is fixed points, not scaled.
    for (const size of [11, FS]) {
      const p = buildProfessionalStyles({ ...RESUME_TEMPLATE_DEFAULTS.professional, fontSize: size }).styles as unknown as Record<string, Style>;
      const w = docxLook("professional", SAMPLE_RESUME);
      close(points(w.headingAfter, size), p.sectionHeadingRow.marginBottom);
      close(points(w.header.headlineBefore, size), p.name.marginBottom);
      close(points(w.header.contactsBefore, size), p.headline.marginBottom);
      close(points({ pt: w.header.below?.padPt }, size), p.header.marginBottom);
      close(points(w.header.after, size), p.thickRule.marginBottom);
      expect(w.pageNumber.color).toBe(hex(p.pageNumber.color));
    }
    const settings = { ...RESUME_TEMPLATE_DEFAULTS.professional, fontSize: 11 };
    const pdf = buildProfessionalStyles(settings).styles as unknown as Record<string, Style>;
    const word = docxLook("professional", SAMPLE_RESUME);
    close(11 * word.header.nameScale, pdf.name.fontSize);
    close(11 * word.header.headlineScale, pdf.headline.fontSize);
    expect(word.header.headlineColor).toBe(hex(pdf.headline.color));
    expect(word.header.headlineCaps).toBe(pdf.headline.textTransform === "uppercase");
    close(11 * word.header.contactsScale, pdf.contactLine.fontSize);
    expect(word.header.below?.width).toBe(pdf.thickRule.borderBottomWidth);
    expect(word.heading.color).toBe(hex(pdf.sectionHeadingLabel.color));
    close(11 * word.heading.scale, pdf.sectionHeadingLabel.fontSize);
    // The PDF draws its heading rule beside the label (a row with a flex rule).
    expect(pdf.sectionHeadingRow.flexDirection).toBe("row");
    expect(word.heading.shape).toMatchObject({
      kind: "side",
      rule: { width: pdf.sectionHeadingRule.borderBottomWidth, color: hex(pdf.sectionHeadingRule.borderBottomColor) },
    });
    expect(word.heading.below).toBeUndefined();
    close(11 * word.list.indent, pdf.bullet.width);
    expect(word.list.color).toBe(hex(pdf.bullet.color));
    expect(word.ink).toBe(hex(pdf.page.color));
  });

  it("simple", () => {
    for (const size of [11, FS]) {
      const p = buildSimpleStyles({ ...RESUME_TEMPLATE_DEFAULTS.simple, fontSize: size }).styles as unknown as Record<string, Style>;
      const w = docxLook("simple", SAMPLE_RESUME);
      close(points({ pt: w.heading.below?.padPt }, size), p.sectionTitle.marginBottom);
      close(points(w.headingAfter, size), p.divider.marginBottom);
      close(points(w.header.headlineBefore, size), p.heading.marginBottom);
      close(points(w.header.contactsBefore, size), p.subheading.marginBottom);
      close(points(w.header.after, size), p.headerBlock.marginBottom);
      expect(w.pageNumber.color).toBe(hex(p.pageNumber.color));
    }
    const settings = { ...RESUME_TEMPLATE_DEFAULTS.simple, fontSize: 11 };
    const pdf = buildSimpleStyles(settings).styles as unknown as Record<string, Style>;
    const word = docxLook("simple", SAMPLE_RESUME);
    close(11 * word.header.nameScale, pdf.heading.fontSize);
    close(11 * word.header.headlineScale, pdf.subheading.fontSize);
    close(11 * word.header.contactsScale, pdf.contactLine.fontSize);
    expect(word.header.contactsColor).toBe(hex(pdf.contactLine.color));
    expect(word.heading.caps).toBe(pdf.sectionTitle.textTransform === "uppercase");
    expect(word.heading.below?.width).toBe(pdf.divider.borderBottomWidth);
    close(11 * word.list.indent, pdf.bullet.width);
    expect(word.ink).toBe(hex(pdf.page.color));
  });
});

// Professional's own sections, as its PDF prints them: kinds the catalog does
// not have (course, licence, other), and two sections of one kind.
describe("Professional prints in Word what it prints in the PDF", () => {
  const resume = (() => {
    const r = structuredClone(SAMPLE_RESUME) as Resume;
    const sections = r.ResumeSections!;
    sections.find((s) => s.sectionType === SectionType.EDUCATION)!.educations![0].description =
      "<p>Thesis on retail pricing</p>";
    const base = { resumeId: r.id };
    sections.push(...([
      { ...base, sectionType: SectionType.COURSE, sectionTitle: "Courses taken", licenseOrCertifications: [{ id: "c1", title: "Docker basics", organization: "Example School" }] },
      { ...base, sectionType: SectionType.OTHER, sectionTitle: "Mentoring", workExperiences: [{ id: "o1", jobTitle: { id: "m", label: "Mentor", value: "mentor" }, Company: { id: "k", label: "Example Club", value: "club" }, startDate: new Date("2023-03-01"), endDate: null, description: "<p>Weekly sessions</p>" }] },
      { ...base, sectionType: SectionType.LICENSE, sectionTitle: "Licences", licenseOrCertifications: [{ id: "l1", title: "Driving licence B" }] },
      { ...base, sectionType: SectionType.CERTIFICATION, sectionTitle: "More certificates", licenseOrCertifications: [{ id: "c2", title: "ISTQB Foundation", organization: "ISTQB", issueDate: new Date("2024-04-01") }] },
    ] as unknown as ResumeSection[]));
    return r;
  })();

  const settings = RESUME_TEMPLATE_DEFAULTS.professional;
  const norm = (s: string) => s.replace(/\s+/g, " ").toLowerCase();

  const wordParagraphs = async () => {
    const { blob } = await generateResumeDocxBlob(resume, settings);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("string");
    return [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => ({
      heading: m[0].includes('<w:pStyle w:val="Heading1"/>'),
      text: [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join("").replace(/&amp;/g, "&"),
    }));
  };

  it("the same sections in the same order", async () => {
    const pdf = norm((await readPdf((await generateResumePdfBlob(resume, settings, FONTS)).blob)).text);
    const headings = (await wordParagraphs()).filter((p) => p.heading).map((p) => p.text);
    const titles = ["Summary", "Skills", "Experience", "Courses taken", "Mentoring", "Education", "Certifications", "Licences", "More certificates", "Projects", "Volunteering", "Languages"];
    expect(headings).toEqual(titles);
    // The PDF prints every one of them, in that order.
    const at = titles.map((t) => pdf.indexOf(norm(t)));
    expect(at.every((i) => i >= 0), `PDF lacks: ${titles.filter((_, i) => at[i] < 0)}`).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  }, 30_000);

  it("the same entries, and what the PDF leaves out stays out", async () => {
    const pdf = norm((await readPdf((await generateResumePdfBlob(resume, settings, FONTS)).blob)).text);
    const word = norm((await wordParagraphs()).map((p) => p.text).join("\n"));
    for (const t of ["Docker basics", "Mentor", "Example Club", "Driving licence B", "ISTQB Foundation"]) {
      expect(pdf).toContain(norm(t));
      expect(word).toContain(norm(t));
    }
    for (const t of ["Thesis on retail pricing", "Weekly sessions"]) {
      expect(pdf).not.toContain(norm(t));
      expect(word).not.toContain(norm(t));
    }
  }, 30_000);
});
