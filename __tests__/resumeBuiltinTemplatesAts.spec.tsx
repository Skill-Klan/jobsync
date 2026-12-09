// @vitest-environment node
// Requirement — resume builder R4 (plan «Конструктор резюме» §5, owner «Бери
// R4», 2026-12-09): the two built-in templates, «Простий» and «Професійний»,
// which every student has whatever the «Шаблони резюме» switch, read cleanly
// in an ATS — by the same
// rules the 30 catalog templates were checked against (knowledge base,
// «Каталог шаблонів резюме» §5а), on the real PDF the real renderer produces:
//   - one column: every line starts at the left margin, and no line holds two
//     runs of text far apart (a right-hand column, a date pushed to the edge);
//   - the name comes first; e-mail, phone and links come out whole;
//   - every section has a heading, whole English words (letter-spacing
//     ≤ 0.06 em, or a parser reads "E X P E R I E N C E"), in order;
//   - each job's dates sit right after its employer, jobs in order;
//   - nothing the student filled in is dropped;
//   - a junior's resume fits one page; only Inter or Tinos is embedded.
import { generateResumePdfBlob } from "@/components/profile/resume-pdf/generateResumePdf";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";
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

describe.each(["simple", "professional"] as const)("the %s template, read back as a parser reads it", (template) => {
  let text = "";
  let upper = "";
  let pages = 0;
  let fonts: string[] = [];
  let runs: Run[] = [];

  beforeAll(async () => {
    const { blob } = await generateResumePdfBlob(resume, RESUME_TEMPLATE_DEFAULTS[template], FONTS);
    ({ text, pages } = await readPdf(blob));
    upper = text.toUpperCase();
    fonts = await embeddedFonts(blob);
    runs = await textRuns(blob);
  }, 30_000);

  // Runs on one baseline make one line, left to right.
  const lines = () => {
    const byY = new Map<number, Run[]>();
    for (const r of runs) {
      const y = Math.round(r.y);
      byY.set(y, [...(byY.get(y) ?? []), r]);
    }
    return [...byY.values()].map((l) => l.sort((a, b) => a.x - b.x));
  };

  it("is one column: each line starts at the left margin", () => {
    const margin = Math.min(...runs.map((r) => r.x));
    // A bullet's text is indented by the bullet's own width, nothing more.
    const offside = lines().filter((l) => l[0].x - margin > 15).map((l) => l.map((r) => r.str).join(" "));
    expect(offside).toEqual([]);
  });

  it("is one column: no line holds two runs far apart", () => {
    const split = lines()
      .filter((l) => l.some((r, i) => i > 0 && r.x - l[i - 1].right > 30))
      .map((l) => l.map((r) => r.str).join(" | "));
    expect(split).toEqual([]);
  });

  it("starts with the name, read apart from the next line, and keeps every contact whole", () => {
    // "Olena KovalJUNIOR" — a name glued to the headline — is a name a parser gets wrong.
    expect(text).toMatch(/^Olena Koval\b/);
    for (const contact of [
      "olena.koval@example.com",
      "+380 67 000 00 00",
      "linkedin.com/in/olena-koval-qa",
      "github.com/okoval",
    ]) {
      expect(text).toContain(contact);
    }
  });

  it("prints every section heading as whole English words, in order", () => {
    const order = [
      "SUMMARY",
      "SKILLS",
      "EXPERIENCE",
      "EDUCATION",
      "CERTIFICATIONS",
      "PROJECTS",
      "VOLUNTEERING",
      "LANGUAGES",
    ];
    const positions = order.map((h) => upper.indexOf(h));
    for (const [i, h] of order.entries()) expect(positions[i], h).toBeGreaterThan(-1);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("keeps each job's dates right after its employer, jobs in order", () => {
    const first = text.search(/Bright Apps\W+Kyiv\W+Jan 2026 – Apr 2026/);
    const second = text.search(/Silpo\W+Lviv\W+Mar 2022 – Dec 2025/);
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(text.indexOf("QA Intern")).toBeLessThan(first);
  });

  it("drops nothing the student filled in", () => {
    // The headline is set in capitals; a parser reads the same words.
    expect(upper).toContain("JUNIOR QA ENGINEER");
    for (const phrase of [
      "moving from retail operations",
      "Test design",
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
    for (const font of fonts) expect(font).toMatch(/^(Inter|Tinos)-/);
  });
});
