import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  TextRun,
  type IBordersOptions,
  type IParagraphOptions,
  type IRunOptions,
  type ParagraphChild,
} from "docx";
import { SectionType, type Resume, type ResumeSection } from "@/models/profile.model";
import { coerceResumeLang, resumeLevelText, resumeMonthYear, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import type { CatalogSection } from "@/models/resumeCatalog.model";
import {
  RESUME_LAYOUT_LABELS,
  defaultResumeExportSettings,
  type ResumeExportSettings,
} from "@/models/resumeExport.model";
import type { PdfFont } from "@/models/pdfExport.model";
import { sanitizeFilename } from "@/components/pdf-export/download";
import { buildContactParts } from "../pdf-contact-parts";
import { docxLook, type Border, type DocxLook } from "./docxLook";
import { htmlToBlocks, plainTextToBlocks, type Block } from "./htmlToBlocks";

// The resume as a Word file (R6, D174): what the PDF prints, in the template's
// look, as text a person edits in Word and a parser reads — one column, no
// tables or text boxes, dates on the employer's line, English headings (D37).

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// The PDF draws in shipped fonts Word may not have; these are their
// everywhere-installed equivalents (Tinos and Cousine share their metrics).
const WORD_FONTS: Record<PdfFont, string> = {
  helvetica: "Arial",
  times: "Times New Roman",
  courier: "Courier New",
};

const A4 = { width: 11906, height: 16838 }; // twips
const twips = (points: number) => Math.round(points * 20);
const halfPoints = (points: number) => Math.max(2, Math.round(points * 2));


const formatDate = (date: Date | string | undefined | null, lang: ResumeLang) =>
  date ? resumeMonthYear(lang, date) : resumeTexts(lang).present;
const formatLocation = (label: string | undefined) =>
  label && label !== "Not specified" ? label : "";

const border = (b: Border, space = 1) => ({
  style: BorderStyle.SINGLE,
  size: b.size,
  color: b.color,
  space,
});

type Ctx = {
  fs: number;
  /** The resume's language: its headings, months and levels (D176). */
  lang: ResumeLang;
  look: DocxLook;
  section: Partial<IParagraphOptions>;
  /** A run in the document's font and size: set on every run as well as by
   *  default, since some viewers (Quick Look among them) ignore the default. */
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


function blocksToParagraphs(ctx: Ctx, blocks: Block[], scale = 1): Paragraph[] {
  const size = halfPoints(ctx.fs * scale);
  return blocks.map((b) =>
    para(ctx, {
      ...(b.kind === "bullet" ? { numbering: { reference: "bullets", level: 0 } } : {}),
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
    }),
  );
}

// "Employer, City | Jan 2026 – Apr 2026", or the dates under the employer.
function orgLines(ctx: Ctx, place: string, dates: string): Paragraph[] {
  const { fs, look } = ctx;
  if (look.datesBelow) {
    return [
      ...(place ? [para(ctx, { keepNext: true, children: [ctx.run(place, { italics: true, color: "222222" })] })] : []),
      para(ctx, {
        keepNext: true,
        children: [ctx.run(dates, { size: halfPoints(fs * 0.92), color: "555555" })],
      }),
    ];
  }
  const children: ParagraphChild[] = [];
  if (place) {
    children.push(ctx.run(place, { italics: true, color: "222222" }), ctx.run(" | ", { color: "888888" }));
  }
  if (dates) children.push(ctx.run(dates, { color: "333333" }));
  return children.length ? [para(ctx, { keepNext: true, children })] : [];
}

function sectionBody(
  ctx: Ctx,
  key: CatalogSection,
  resume: Resume,
  entryGap: number,
): Paragraph[] {
  const find = (type: SectionType): ResumeSection | undefined =>
    resume.ResumeSections?.find((s) => s.sectionType === type);
  const gap = (i: number) => (i === 0 ? 0 : twips(entryGap));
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
            ? orgLines(ctx, p.role ?? "", dates)
            : p.role
              ? [line([ctx.run(p.role, { italics: true, color: "222222" })])]
              : []),
          ...(p.url ? [line([new ExternalHyperlink({ link: p.url, children: [ctx.run(p.url)] })])] : []),
          ...blocksToParagraphs(ctx, plainTextToBlocks(p.description)),
        ];
      });
    case "volunteering":
      return (find(SectionType.VOLUNTEERING)?.volunteering ?? []).flatMap((v, i) => [
        title(v.role, i),
        ...orgLines(ctx, v.organization, `${formatDate(v.startDate, ctx.lang)} – ${formatDate(v.endDate, ctx.lang)}`),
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
          ...orgLines(ctx, cert.organization ?? "", dates),
          ...(cert.credentialUrl
            ? [line([new ExternalHyperlink({ link: cert.credentialUrl, children: [ctx.run(cert.credentialUrl)] })])]
            : []),
        ];
      });
  }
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
  const lastGap = { after: twips(fs * 1.1) };

  out.push(
    new Paragraph({
      alignment,
      keepNext: true,
      spacing: { line: 240, ...(info.headline || parts.length ? {} : lastGap) },
      ...(h.above ? { border: { top: border(h.above, 4) } } : {}),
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
          }),
        ],
      }),
    );
  }
  if (parts.length) {
    const size = halfPoints(fs * h.contactsScale);
    const children: ParagraphChild[] = [];
    parts.forEach((part, i) => {
      if (i > 0) children.push(ctx.run(h.contactSep, { size, color: "888888" }));
      children.push(
        part.href
          ? new ExternalHyperlink({
              link: part.href,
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
          ...(h.contactsAbove ? { top: border(h.contactsAbove, 4) } : {}),
          ...(h.below ? { bottom: border(h.below, 6) } : {}),
        },
        children,
      }),
    );
  } else if (h.below && out.length) {
    // The rule goes under whatever closes the header.
    const last = out.pop()!;
    out.push(last, new Paragraph({ border: { bottom: border(h.below, 1) }, spacing: lastGap, children: [] }));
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
  const base: Ctx = { fs, lang, look, section: {}, run };

  const sectionParagraphs = look.sections
    .map(({ key, title }) => ({ key, title, body: sectionBody(base, key, resume, settings.entrySpacing) }))
    .filter((s) => s.body.length > 0)
    .flatMap(({ key, title }, i) => {
      const sectionBorder: IBordersOptions = look.leftBar
        ? { left: border(look.leftBar, Math.round(fs * 0.8)) }
        : {};
      const ctx: Ctx = { ...base, section: { border: sectionBorder } };
      const hd = look.heading;
      const headingBorder: IBordersOptions = {
        ...(hd.below ? { bottom: border(hd.below, 1) } : {}),
        ...(hd.above ? { top: border(hd.above, 3) } : {}),
        ...(look.divider ? { top: border(look.divider, 4) } : {}),
      };
      return [
        para(ctx, {
          keepNext: true,
          alignment: hd.center ? AlignmentType.CENTER : undefined,
          spacing: { before: i === 0 ? 0 : twips(settings.sectionSpacing), after: twips(fs * 0.35), line: 240 },
          border: headingBorder,
          children: [
            ctx.run(title, {
              bold: hd.bold || undefined,
              allCaps: hd.caps || undefined,
              characterSpacing: hd.caps ? Math.round(fs * 0.05 * 20) : undefined,
              underline: hd.underline ? {} : undefined,
              color: hd.color,
              size: halfPoints(fs * hd.scale),
            }),
          ],
        }),
        ...sectionBody(ctx, key, resume, settings.entrySpacing),
      ];
    });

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
          run: { font, size: halfPoints(fs), color: "111111" },
          paragraph: { spacing: { line: Math.round(240 * settings.lineHeight), after: 0 } },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: "bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: twips(fs * 1.15), hanging: twips(fs * 1.15) } } },
            },
          ],
        },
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
