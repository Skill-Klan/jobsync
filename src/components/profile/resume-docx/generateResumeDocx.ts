import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  LeaderType,
  LevelFormat,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  Tab,
  TabStopType,
  TextRun,
  type IBordersOptions,
  type ILevelsOptions,
  type IParagraphOptions,
  type IRunOptions,
  type ParagraphChild,
} from "docx";
import { SectionType, type Resume, type ResumeSection } from "@/models/profile.model";
import { coerceResumeLang, resumeLevelText, resumeMonthYear, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import type { CatalogSection } from "@/models/resumeCatalog.model";
import { CATALOG_TEXT, MAX_TRACKING_EM, PROFESSIONAL_LOOK, type PaddedRule, type Rule } from "@/models/resumeLook.model";
import {
  RESUME_LAYOUT_LABELS,
  defaultResumeExportSettings,
  type ResumeExportSettings,
} from "@/models/resumeExport.model";
import type { PdfFont } from "@/models/pdfExport.model";
import { sanitizeFilename } from "@/components/pdf-export/download";
import { buildContactParts } from "../pdf-contact-parts";
import { extraBlocks } from "../resume-pdf/extraEntries";
import { docxLook, type DocxLook } from "./docxLook";
import { htmlToBlocks, plainTextToBlocks, type Block } from "./htmlToBlocks";

// The resume as a Word file (R6, D174): what the PDF prints, in the template's
// look, as text a person edits in Word and a parser reads — one column, no
// tables or text boxes, dates on the employer's line, headings in the resume's
// language (D176).
//
// Section titles are Word's own Heading 1 and body text is Normal: Word's
// navigation lists the sections, and changing a style changes every heading at
// once. So a heading's run carries no formatting of its own — the look lives in
// the style. Rules Word cannot draw the PDF's way:
//   - a rule beside a heading (side-rule, Professional) is a right tab with an
//     underscore leader: it runs from the text to the margin at the baseline,
//     with the leader's own thickness, not the PDF's 0.75 pt at mid-height;
//   - a short stroke under a heading (center-short, short-left) is an empty
//     "Heading Rule" paragraph whose indents leave the stroke's length, since a
//     paragraph border always spans the paragraph's width;
//   - the black band across the top of the page is a thick rule over the name.

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// The PDF draws in shipped fonts Word may not have; these are their
// everywhere-installed equivalents (Tinos and Cousine share their metrics;
// Inter and Arial do not, so a line may wrap a little differently).
const WORD_FONTS: Record<PdfFont, string> = {
  helvetica: "Arial",
  times: "Times New Roman",
  courier: "Courier New",
};

const A4 = { width: 11906, height: 16838 }; // twips
const twips = (points: number) => Math.round(points * 20);
const halfPoints = (points: number) => Math.max(2, Math.round(points * 2));
/** The deepest list level Word keeps (0–8). */
const MAX_LEVEL = 8;
const HEADING_RULE_STYLE = "HeadingRule";

const formatDate = (date: Date | string | undefined | null, lang: ResumeLang) =>
  date ? resumeMonthYear(lang, date) : resumeTexts(lang).present;
const formatLocation = (label: string | undefined) =>
  label && label !== "Not specified" ? label : "";

// An address typed without its scheme ("github.com/x") would be a relative
// link in Word, which goes nowhere. A scheme of its own (https:, mailto:) stays.
export function linkTarget(url: string): string {
  const trimmed = url.trim();
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, "")}`;
}

/** A border, its width in eighths of a point as Word keeps it; the space to the text is in points (0–31). */
const border = (rule: Rule, space: number) => ({
  style: BorderStyle.SINGLE,
  size: Math.max(2, Math.min(96, Math.round(rule.width * 8))),
  color: rule.color,
  space: Math.max(0, Math.min(31, Math.round(space))),
});

type Ctx = {
  fs: number;
  /** The resume's language: its headings, months and levels (D176). */
  lang: ResumeLang;
  look: DocxLook;
  section: Partial<IParagraphOptions>;
  entrySpacing: number;
  /** The next numbered list's instance: each <ol> in the file counts from 1. */
  lists: { next: number };
  /** A run in the document's font and size: set on every body run as well as
   *  by default, since some viewers (Quick Look among them) ignore the default. */
  run: (text: string, options?: IRunOptions) => TextRun;
};

function para(ctx: Ctx, options: IParagraphOptions): Paragraph {
  const borders: IBordersOptions = {
    ...(ctx.section.border ?? {}),
    ...(options.border ?? {}),
  };
  return new Paragraph({
    ...options,
    ...(Object.keys(borders).length ? { border: borders } : {}),
  });
}

function link(ctx: Ctx, url: string, options: IRunOptions = {}) {
  return new ExternalHyperlink({ link: linkTarget(url), children: [ctx.run(url, options)] });
}

function blocksToParagraphs(ctx: Ctx, blocks: Block[], scale = 1): Paragraph[] {
  const size = halfPoints(ctx.fs * scale);
  const instances = new Map<number, number>();
  return blocks.map((b) => {
    const level = Math.min(b.level ?? 0, MAX_LEVEL);
    let numbering: IParagraphOptions["numbering"];
    if (b.kind === "bullet") numbering = { reference: "bullets", level };
    if (b.kind === "number") {
      const key = b.list ?? 0;
      if (!instances.has(key)) instances.set(key, ctx.lists.next++);
      numbering = { reference: "numbers", level, instance: instances.get(key)! };
    }
    return para(ctx, {
      ...(numbering ? { numbering } : {}),
      spacing: { before: b.kind === "h2" ? twips(3) : 0, after: twips(2) },
      children: b.runs.map((r) =>
        r.br
          ? new TextRun({ break: 1 })
          : ctx.run(r.text, {
              bold: r.bold || b.kind === "h2" || undefined,
              italics: r.italic || undefined,
              size,
            }),
      ),
    });
  });
}

// "Employer, City | Jan 2026 – Apr 2026", or the dates under the employer.
// A missing half leaves neither a separator nor an empty line behind.
function orgLines(ctx: Ctx, place: string, dates: string, colors: OrgColors): Paragraph[] {
  const { fs, look } = ctx;
  if (look.datesBelow) {
    return [
      ...(place ? [para(ctx, { keepNext: true, children: [ctx.run(place, { italics: true, color: colors.org })] })] : []),
      ...(dates
        ? [
            para(ctx, {
              keepNext: true,
              children: [ctx.run(dates, { size: halfPoints(fs * colors.datesBelow.scale), color: colors.datesBelow.color })],
            }),
          ]
        : []),
    ];
  }
  const children: ParagraphChild[] = [];
  if (place) children.push(ctx.run(place, { italics: true, color: colors.org }));
  if (place && dates) children.push(ctx.run(" | ", { color: colors.separator }));
  if (dates) children.push(ctx.run(dates, { color: colors.dates }));
  return children.length ? [para(ctx, { keepNext: true, children })] : [];
}

type OrgColors = { org: string; dates: string; separator: string; datesBelow: { scale: number; color: string } };

function sectionBody(ctx: Ctx, key: CatalogSection, resume: Resume, colors: OrgColors): Paragraph[] {
  const find = (type: SectionType): ResumeSection | undefined =>
    resume.ResumeSections?.find((s) => s.sectionType === type);
  const gap = (i: number) => (i === 0 ? 0 : twips(ctx.entrySpacing));
  const title = (text: string, i: number) =>
    para(ctx, { keepNext: true, spacing: { before: gap(i) }, children: [ctx.run(text, { bold: true })] });
  const line = (children: ParagraphChild[]) => para(ctx, { children });

  switch (key) {
    case "summary":
    case "profile":
    case "quals":
      return blocksToParagraphs(
        ctx,
        htmlToBlocks(find(SectionType.SUMMARY)?.summary?.content),
        ctx.look.bigSummary ? 1.18 : 1,
      );
    case "skills": {
      const skills = [...(find(SectionType.SKILLS)?.skills ?? [])].sort((a, b) => a.order - b.order);
      const groups = new Map<string, string[]>();
      for (const s of skills) {
        const label = s.Tag?.label;
        if (!label) continue;
        const cat = s.category ?? "";
        groups.set(cat, [...(groups.get(cat) ?? []), label]);
      }
      return [...groups.entries()].map(([cat, labels]) =>
        line([
          ...(cat ? [ctx.run(`${cat}: `, { bold: true })] : []),
          ctx.run(labels.join(ctx.look.skillSep)),
        ]),
      );
    }
    case "experience":
      return (find(SectionType.EXPERIENCE)?.workExperiences ?? []).flatMap((exp, i) => [
        title(exp.jobTitle?.label ?? "", i),
        ...orgLines(
          ctx,
          [exp.Company?.label, formatLocation(exp.location?.label)].filter(Boolean).join(", "),
          `${formatDate(exp.startDate, ctx.lang)} – ${formatDate(exp.endDate, ctx.lang)}`,
          colors,
        ),
        ...blocksToParagraphs(ctx, htmlToBlocks(exp.description)),
      ]);
    case "education":
      return (find(SectionType.EDUCATION)?.educations ?? []).flatMap((edu, i) => [
        title([edu.degree, edu.fieldOfStudy].filter(Boolean).join(", ") || edu.institution, i),
        ...orgLines(
          ctx,
          [edu.institution, formatLocation(edu.location?.label)].filter(Boolean).join(", "),
          `${formatDate(edu.startDate, ctx.lang)} – ${formatDate(edu.endDate, ctx.lang)}`,
          colors,
        ),
        ...blocksToParagraphs(ctx, htmlToBlocks(edu.description)),
      ]);
    case "projects":
      return (find(SectionType.PROJECT)?.projects ?? []).flatMap((p, i) => {
        const dates = p.startDate
          ? `${formatDate(p.startDate, ctx.lang)} – ${p.endDate ? formatDate(p.endDate, ctx.lang) : resumeTexts(ctx.lang).present}`
          : "";
        return [
          title(p.name, i),
          ...(dates
            ? orgLines(ctx, p.role ?? "", dates, colors)
            : p.role
              ? [line([ctx.run(p.role, { italics: true, color: colors.org })])]
              : []),
          ...(p.url ? [line([link(ctx, p.url)])] : []),
          ...blocksToParagraphs(ctx, plainTextToBlocks(p.description)),
        ];
      });
    case "volunteering":
      return (find(SectionType.VOLUNTEERING)?.volunteering ?? []).flatMap((v, i) => [
        title(v.role, i),
        ...orgLines(ctx, v.organization, `${formatDate(v.startDate, ctx.lang)} – ${formatDate(v.endDate, ctx.lang)}`, colors),
        ...blocksToParagraphs(ctx, plainTextToBlocks(v.description)),
      ]);
    case "languages":
      return (find(SectionType.LANGUAGE)?.languages ?? []).map((l) =>
        line([ctx.run(`${l.name}: `, { bold: true }), ctx.run(resumeLevelText(ctx.lang, l.level))]),
      );
    case "courses":
    case "certifications":
      return (find(SectionType.CERTIFICATION)?.licenseOrCertifications ?? []).flatMap((cert, i) => {
        const dates = [cert.issueDate, cert.expirationDate]
          .filter(Boolean)
          .map((d) => formatDate(d, ctx.lang))
          .join(" – ");
        return [
          title(cert.title, i),
          ...orgLines(ctx, cert.organization ?? "", dates, colors),
          ...(cert.credentialUrl ? [line([link(ctx, cert.credentialUrl)])] : []),
        ];
      });
  }
}

const CATALOG_COLORS: OrgColors = {
  org: CATALOG_TEXT.org,
  dates: CATALOG_TEXT.dates,
  separator: CATALOG_TEXT.separator,
  datesBelow: CATALOG_TEXT.datesBelow,
};

// "2017 – 2021": Professional gives a school only its years.
const yearRange = (start: Date, end: Date | null | undefined, lang: ResumeLang) =>
  `${new Date(start).getFullYear()} – ${end ? new Date(end).getFullYear() : resumeTexts(lang).present}`;

// Professional prints what its PDF prints, in its order (ProfessionalTemplate):
// summary, skills, experience; then course, project and other sections in the
// resume's order; education (its years, no description); every certificate
// and licence section; then projects, volunteering and languages.
function professionalSections(ctx: Ctx, resume: Resume): { title: string; body: Paragraph[] }[] {
  const P = PROFESSIONAL_LOOK;
  const all = resume.ResumeSections ?? [];
  const find = (type: SectionType) => all.find((s) => s.sectionType === type);
  const joined = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(P.separator);
  const metaRun = (text: string) => ctx.run(text, { size: halfPoints((ctx.fs * P.size.meta) / 11), color: P.grey });
  const metaLink = (url: string) => link(ctx, url, { size: halfPoints((ctx.fs * P.size.meta) / 11), color: P.grey });
  const gap = (i: number) => (i === 0 ? 0 : twips(ctx.entrySpacing));
  const title = (text: string, i: number) =>
    text ? [para(ctx, { keepNext: true, spacing: { before: gap(i) }, children: [ctx.run(text, { bold: true, color: P.ink })] })] : [];
  const meta = (child: ParagraphChild) => para(ctx, { keepNext: true, children: [child] });
  const dates = (from: Date | undefined | null, to: Date | undefined | null) =>
    `${formatDate(from, ctx.lang)} – ${formatDate(to, ctx.lang)}`;
  type Job = NonNullable<ResumeSection["workExperiences"]>[number];
  const job = (exp: Job, i: number, withDescription: boolean) => [
    ...title(exp.jobTitle?.label ?? "", i),
    meta(metaRun(joined(exp.Company?.label, formatLocation(exp.location?.label), dates(exp.startDate, exp.endDate)))),
    ...(withDescription ? blocksToParagraphs(ctx, htmlToBlocks(exp.description)) : []),
  ];
  const certLike = (section: ResumeSection) =>
    (section.licenseOrCertifications ?? []).flatMap((cert, i) => {
      const line = joined(
        cert.organization,
        [cert.issueDate, cert.expirationDate].filter(Boolean).map((d) => formatDate(d, ctx.lang)).join(" – "),
      );
      return [
        ...title(cert.title, i),
        ...(line ? [meta(metaRun(line))] : []),
        ...(cert.credentialUrl ? [meta(metaLink(cert.credentialUrl))] : []),
      ];
    });

  const out: { title: string; body: Paragraph[] }[] = [];
  const add = (title: string, body: Paragraph[]) => {
    if (body.length) out.push({ title, body });
  };

  const summary = find(SectionType.SUMMARY);
  if (summary?.summary?.content) add(summary.sectionTitle, blocksToParagraphs(ctx, htmlToBlocks(summary.summary.content)));

  const skills = find(SectionType.SKILLS);
  if (skills) {
    const groups = new Map<string, string[]>();
    for (const s of [...(skills.skills ?? [])].sort((a, b) => a.order - b.order)) {
      if (!s.Tag?.label) continue;
      groups.set(s.category ?? "", [...(groups.get(s.category ?? "") ?? []), s.Tag.label]);
    }
    add(
      skills.sectionTitle,
      [...groups.entries()].map(([cat, labels]) =>
        para(ctx, { children: [...(cat ? [ctx.run(`${cat}: `, { bold: true })] : []), ctx.run(labels.join(P.separator))] }),
      ),
    );
  }

  const experience = find(SectionType.EXPERIENCE);
  if (experience) add(experience.sectionTitle, (experience.workExperiences ?? []).flatMap((e, i) => job(e, i, true)));

  for (const sec of all.filter((s) => [SectionType.COURSE, SectionType.PROJECT, SectionType.OTHER].includes(s.sectionType))) {
    if (sec.workExperiences?.length) add(sec.sectionTitle, sec.workExperiences.flatMap((e, i) => job(e, i, false)));
    else if (sec.licenseOrCertifications?.length) add(sec.sectionTitle, certLike(sec));
  }

  const education = find(SectionType.EDUCATION);
  if (education) {
    add(
      education.sectionTitle,
      (education.educations ?? []).flatMap((edu, i) => [
        ...title([edu.degree, edu.fieldOfStudy].filter(Boolean).join(", "), i),
        meta(metaRun(joined(edu.institution, yearRange(edu.startDate, edu.endDate, ctx.lang)))),
      ]),
    );
  }

  for (const sec of all.filter((s) => [SectionType.CERTIFICATION, SectionType.LICENSE].includes(s.sectionType))) {
    add(sec.sectionTitle, certLike(sec));
  }

  const urls = new Set((find(SectionType.PROJECT)?.projects ?? []).map((p) => p.url).filter(Boolean));
  for (const block of extraBlocks(all, ctx.lang)) {
    add(
      block.heading,
      block.entries.flatMap((entry, i) => [
        ...title(entry.title, i),
        ...entry.meta.map((m) => meta(urls.has(m) ? metaLink(m) : metaRun(m))),
        // extraBlocks draws a bullet as "• "; in Word it is a list item again.
        ...blocksToParagraphs(
          ctx,
          entry.body.map((l) =>
            l.startsWith("• ")
              ? { kind: "bullet" as const, level: 0, runs: [{ text: l.slice(2) }] }
              : { kind: "p" as const, runs: [{ text: l }] },
          ),
        ),
      ]),
    );
  }
  return out;
}

function header(ctx: Ctx, resume: Resume): Paragraph[] {
  const info = resume.ContactInfo;
  if (!info) return [];
  const { fs, look } = ctx;
  const h = look.header;
  const alignment = h.center ? AlignmentType.CENTER : undefined;
  const name = `${info.firstName ?? ""} ${info.lastName ?? ""}`.trim();
  const out: Paragraph[] = [];
  const parts = buildContactParts(info);
  const lastGap = { after: twips(fs * CATALOG_TEXT.headerGap) };
  const space = (r: PaddedRule, fallback: number) => fs * (r.pad ?? fallback);

  out.push(
    new Paragraph({
      alignment,
      keepNext: true,
      spacing: { line: 240, ...(info.headline || parts.length ? {} : lastGap) },
      ...(h.above ? { border: { top: border(h.above, space(h.above, 0.35)) } } : {}),
      children: [ctx.run(name, { bold: h.nameBold, size: halfPoints(fs * h.nameScale) })],
    }),
  );
  if (info.headline) {
    out.push(
      new Paragraph({
        alignment,
        keepNext: true,
        spacing: { before: twips(fs * 0.2), ...(parts.length ? {} : lastGap) },
        children: [
          ctx.run(info.headline, {
            size: halfPoints(fs * h.headlineScale),
            color: h.headlineColor,
            allCaps: h.headlineCaps || undefined,
            characterSpacing: h.headlineCaps ? Math.round(fs * h.headlineScale * MAX_TRACKING_EM * 20) : undefined,
          }),
        ],
      }),
    );
  }
  if (parts.length) {
    const size = halfPoints(fs * h.contactsScale);
    const children: ParagraphChild[] = [];
    parts.forEach((part, i) => {
      if (i > 0) children.push(ctx.run(h.contactSep, { size, color: h.separatorColor }));
      children.push(
        part.href
          ? new ExternalHyperlink({
              link: linkTarget(part.href),
              children: [ctx.run(part.text, { size, color: h.contactsColor })],
            })
          : ctx.run(part.text, { size, color: h.contactsColor }),
      );
    });
    out.push(
      new Paragraph({
        alignment,
        spacing: { before: twips(fs * 0.35), ...lastGap },
        border: {
          ...(h.contactsAbove ? { top: border(h.contactsAbove, space(h.contactsAbove, 0.4)) } : {}),
          ...(h.below ? { bottom: border(h.below, space(h.below, 0.6)) } : {}),
        },
        children,
      }),
    );
  } else if (h.below && out.length) {
    // The rule goes under whatever closes the header.
    out.push(new Paragraph({ border: { bottom: border(h.below, 1) }, spacing: lastGap, children: [] }));
  }
  return out;
}

export function buildResumeDocx(
  resume: Resume,
  settings: ResumeExportSettings = defaultResumeExportSettings,
): Document {
  const look = docxLook(settings.template, resume);
  const fs = settings.fontSize;
  const font = WORD_FONTS[settings.font];
  const run = (text: string, options: IRunOptions = {}) =>
    new TextRun({ text, font, size: halfPoints(fs), ...options });
  const lang = coerceResumeLang(resume.language);
  const contentWidth = A4.width - 2 * twips(settings.marginHorizontal);
  const base: Ctx = { fs, lang, look, section: {}, entrySpacing: settings.entrySpacing, lists: { next: 0 }, run };
  const sectionCtx: Ctx = {
    ...base,
    section: look.leftBar ? { border: { left: border(look.leftBar, fs * (look.leftBar.pad ?? 0.8)) } } : {},
  };

  const professional = settings.template === "professional";
  const groups = professional
    ? professionalSections(sectionCtx, resume)
    : look.sections.map(({ key, title }) => ({ title, body: sectionBody(sectionCtx, key, resume, CATALOG_COLORS) }));

  const hd = look.heading;
  const shape = hd.shape;
  const sectionParagraphs = groups
    .filter((g) => g.body.length > 0)
    .flatMap(({ title, body }, i) => [
      para(sectionCtx, {
        heading: HeadingLevel.HEADING_1,
        ...(i === 0 ? { spacing: { before: 0 } } : {}),
        children: [
          new TextRun({ text: title }),
          ...(shape?.kind === "side" ? [new TextRun({ children: [new Tab()] })] : []),
        ],
      }),
      ...(shape?.kind === "short" ? [para(sectionCtx, { style: HEADING_RULE_STYLE, children: [] })] : []),
      ...body,
    ]);

  const headingBorders: IBordersOptions = {
    ...(hd.below ? { bottom: border(hd.below, fs * (hd.below.pad ?? 0.1)) } : {}),
    ...(hd.above ? { top: border(hd.above, fs * (hd.above.pad ?? 0.3)) } : {}),
    ...(look.divider ? { top: border(look.divider, fs * (look.divider.pad ?? 0.45)) } : {}),
  };
  const headingAfter = shape?.kind === "short" ? 0 : twips(fs * look.headingGap);

  // The short stroke's paragraph: its indents leave the stroke's length.
  const ruleIndent =
    shape?.kind === "short"
      ? shape.align === "center"
        ? { left: Math.round((contentWidth - twips(shape.length)) / 2), right: Math.round((contentWidth - twips(shape.length)) / 2) }
        : { left: 0, right: contentWidth - twips(shape.length) }
      : undefined;

  const listLevels = (format: (typeof LevelFormat)[keyof typeof LevelFormat], text: (level: number) => string): ILevelsOptions[] =>
    Array.from({ length: MAX_LEVEL + 1 }, (_, level) => ({
      level,
      format,
      text: text(level),
      alignment: AlignmentType.LEFT,
      style: {
        paragraph: { indent: { left: twips(fs * look.list.indent * (level + 1)), hanging: twips(fs * look.list.indent) } },
        ...(look.list.color ? { run: { color: look.list.color } } : {}),
      },
    }));

  const footer = settings.showPageNumbers
    ? {
        footers: {
          // A one-page resume prints no number, like the PDF; the first page
          // of a longer one goes without as well.
          first: new Footer({ children: [new Paragraph({ children: [] })] }),
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    children: [resumeTexts(lang).pageParts[0], PageNumber.CURRENT, resumeTexts(lang).pageParts[1], PageNumber.TOTAL_PAGES],
                    font,
                    size: halfPoints(fs * (9 / 11)),
                    color: "444444",
                  }),
                ],
              }),
            ],
          }),
        },
      }
    : {};

  return new Document({
    creator: "SkillKlan Job",
    title: resume.title,
    styles: {
      default: {
        document: {
          run: { font, size: halfPoints(fs), color: look.ink },
          paragraph: { spacing: { line: Math.round(240 * settings.lineHeight), after: 0 } },
        },
        heading1: {
          run: {
            font,
            size: halfPoints(fs * hd.scale),
            bold: true,
            color: hd.color ?? look.ink,
            allCaps: hd.caps || undefined,
            characterSpacing: hd.caps ? Math.round(fs * (hd.tracking ?? MAX_TRACKING_EM) * 20) : undefined,
            underline: hd.underline ? {} : undefined,
          },
          paragraph: {
            // Word's navigation goes by the outline level.
            outlineLevel: 0,
            keepNext: true,
            keepLines: true,
            alignment: hd.center ? AlignmentType.CENTER : AlignmentType.LEFT,
            spacing: { before: twips(settings.sectionSpacing), after: headingAfter, line: 240 },
            ...(Object.keys(headingBorders).length ? { border: headingBorders } : {}),
            ...(shape?.kind === "side"
              ? { tabStops: [{ type: TabStopType.RIGHT, position: contentWidth, leader: LeaderType.UNDERSCORE }] }
              : {}),
          },
        },
      },
      paragraphStyles: [
        { id: "Normal", name: "Normal", quickFormat: true, run: { font, size: halfPoints(fs), color: look.ink } },
        ...(shape?.kind === "short" && ruleIndent
          ? [
              {
                id: HEADING_RULE_STYLE,
                name: "Heading Rule",
                basedOn: "Normal",
                next: "Normal",
                paragraph: {
                  keepNext: true,
                  indent: ruleIndent,
                  spacing: { before: twips(fs * shape.above), after: twips(fs * shape.below), line: 20, lineRule: LineRuleType.EXACT },
                  border: { bottom: border(shape.rule, 0) },
                },
                run: { size: 2 },
              },
            ]
          : []),
      ],
    },
    numbering: {
      config: [
        { reference: "bullets", levels: listLevels(LevelFormat.BULLET, () => "•") },
        { reference: "numbers", levels: listLevels(LevelFormat.DECIMAL, (level) => `%${level + 1}.`) },
      ],
    },
    sections: [
      {
        properties: {
          titlePage: settings.showPageNumbers,
          page: {
            size: A4,
            margin: {
              top: twips(settings.marginVertical),
              bottom: twips(settings.marginVertical),
              left: twips(settings.marginHorizontal),
              right: twips(settings.marginHorizontal),
            },
          },
        },
        ...footer,
        children: [...header(base, resume), ...sectionParagraphs],
      },
    ],
  });
}

export async function generateResumeDocxBlob(
  resume: Resume,
  settings: ResumeExportSettings = defaultResumeExportSettings,
): Promise<{ blob: Blob; filename: string }> {
  const doc = buildResumeDocx(resume, settings);
  const blob = await Packer.toBlob(doc);
  const typed = blob.type === DOCX_MIME ? blob : new Blob([blob], { type: DOCX_MIME });
  const filename = `${sanitizeFilename(resume.title, "resume")} - ${RESUME_LAYOUT_LABELS[settings.template]}.docx`;
  return { blob: typed, filename };
}
