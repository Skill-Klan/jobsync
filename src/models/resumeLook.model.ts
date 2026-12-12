import type { CatalogHeader, CatalogHeading, CatalogTemplateSpec } from "./resumeCatalog.model";

// How the resume templates look, as numbers both renderers read: the PDF
// sheets (resume-pdf/styles) and the Word file (resume-docx, R6). One table, so
// the two cannot drift apart. Colours are hex without "#"; widths are points;
// "scale", "pad" and "gap" are multiples of the person's base font size.

export type Rule = { width: number; color: string };
/** A rule with the space between it and the text: in base sizes (pad) or in fixed points (padPt). */
export type PaddedRule = Rule & { pad?: number; padPt?: number };
/** A space: in base sizes (em), in fixed points (pt), or both added. */
export type Space = { em?: number; pt?: number };

/**
 * A rule drawn as a shape of its own, never as characters a parser could read
 * into the heading: beside the heading to the right edge, or a short stroke
 * under it.
 */
export type SideRule = { kind: "side"; rule: Rule; /** Space before the rule, base sizes. */ gap: number };
export type ShortRule = {
  kind: "short";
  align: "center" | "left";
  /** Length of the stroke, points. */
  length: number;
  rule: Rule;
  /** Space above and below the stroke, base sizes. */
  above: number;
  below: number;
};
export type HeadingShape = SideRule | ShortRule;

export type HeadingLook = {
  /** Size, in base sizes. */
  scale: number;
  caps: boolean;
  /** Letter-spacing of the capitals, in em. */
  tracking?: number;
  color?: string;
  center?: boolean;
  underline?: boolean;
  below?: PaddedRule;
  above?: PaddedRule;
  shape?: HeadingShape;
};

// --- the catalog templates (CatalogTemplate) ---

export const CATALOG_INK = "111111";

// Wider than 0.06 em and a parser reads a heading letter by letter: "E X P …"
// (the owner's ATS check, D169).
export const MAX_TRACKING_EM = 0.06;

const HEADING_SCALE = 1.06;
const CAPS = { caps: true, tracking: MAX_TRACKING_EM } as const;
const plain = { scale: HEADING_SCALE, caps: false } as const;

export const CATALOG_SIDE_RULE: SideRule = { kind: "side", rule: { width: 0.75, color: CATALOG_INK }, gap: 0.6 };
export const CATALOG_SHORT_RULE: Record<ShortRule["align"], ShortRule> = {
  center: { kind: "short", align: "center", length: 52, rule: { width: 0.75, color: CATALOG_INK }, above: 0.25, below: 0.35 },
  left: { kind: "short", align: "left", length: 33, rule: { width: 1.5, color: CATALOG_INK }, above: 0.25, below: 0.35 },
};
export const CATALOG_TOP_BAND: Rule = { width: 5, color: CATALOG_INK };

export const CATALOG_HEADING_LOOK: Record<CatalogHeading, HeadingLook> = {
  bold: plain,
  caps: { ...plain, ...CAPS },
  "caps-grey": { ...plain, ...CAPS, color: "555555" },
  "caps-rule": { ...plain, ...CAPS, below: { width: 0.75, color: CATALOG_INK, pad: 0.15 } },
  "caps-over": { ...plain, ...CAPS, above: { width: 0.75, color: CATALOG_INK, pad: 0.35 } },
  "center-short": {
    ...plain,
    caps: true,
    tracking: 0.05,
    center: true,
    scale: 1.02,
    shape: CATALOG_SHORT_RULE.center,
  },
  "serif-center": { ...plain, center: true, scale: 1.25 },
  "short-left": { ...plain, shape: CATALOG_SHORT_RULE.left },
  "side-rule": { ...plain, shape: CATALOG_SIDE_RULE },
  "rule-caps": { ...plain, caps: true, tracking: 0.05, scale: 0.98, below: { width: 0.5, color: "555555" } },
  underline: { ...plain, underline: true },
  thick: { ...plain, caps: true, tracking: 0.05, below: { width: 2.25, color: CATALOG_INK, pad: 0.1 } },
  leftbar: plain,
  divider: { ...plain, ...CAPS, scale: 0.95, color: "444444" },
};

/** Space under a heading, in base sizes; a heading with a shape leaves it to the shape. */
export const CATALOG_HEADING_GAP = 0.35;

export function catalogNameScale(header: CatalogHeader): number {
  return header === "left-small" ? 1.5 : header === "left-big" ? 3 : 2.25;
}

export const CATALOG_TEXT = {
  headline: { scale: 1.12, color: "222222", gap: 0.2 },
  contacts: { scale: 0.92, color: "333333", gap: 0.35 },
  separator: "888888",
  org: "222222",
  dates: "333333",
  datesBelow: { scale: 0.92, color: "555555" },
  /** Space under the whole header, in base sizes. */
  headerGap: 1.1,
} as const;

export function catalogHeaderRules(spec: CatalogTemplateSpec): {
  /** A black band across the top of the page (drawn in the PDF as a shape, in Word as a rule over the name). */
  band?: Rule;
  above?: PaddedRule;
  below?: PaddedRule;
  contactsAbove?: PaddedRule & { gap: number };
} {
  return {
    band: spec.topBand ? CATALOG_TOP_BAND : undefined,
    above: spec.header === "letter" ? { width: 1.5, color: CATALOG_INK, pad: 0.7 } : undefined,
    below: spec.header === "left-rule" ? { width: 0.75, color: CATALOG_INK, pad: 0.7 } : undefined,
    contactsAbove:
      spec.header === "letter" ? { width: 0.75, color: "999999", pad: 0.4, gap: 0.6 } : undefined,
  };
}

/** Rules that belong to a whole section, not its heading. */
export function catalogSectionRules(spec: CatalogTemplateSpec): {
  leftBar?: PaddedRule;
  divider?: PaddedRule;
} {
  return {
    leftBar: spec.heading === "leftbar" ? { width: 2.25, color: CATALOG_INK, pad: 0.8 } : undefined,
    divider: spec.heading === "divider" ? { width: 0.75, color: "BBBBBB", pad: 0.45 } : undefined,
  };
}

/** Width of a list marker's column, in base sizes. */
export const CATALOG_BULLET_WIDTH = 1.15;

/** The larger summary of a template for a long gap or a career change (bigSummary). */
export const CATALOG_BIG_SUMMARY = { scale: 1.18, lineHeight: 1.5 } as const;

/** What sits between the employer and the dates, and between contacts. */
export const CATALOG_SEPARATOR = " | ";

/** The page number, in base sizes at 11 pt (9 pt), and its colour per sheet. */
export const PAGE_NUMBER = { size: 9, catalog: "444444", simple: "444444", professional: "555555" } as const;

// --- the two original sheets. Sizes are points at the base size of 11 ---

export const PROFESSIONAL_LOOK = {
  accent: "34506E",
  ink: "1A1A1A",
  grey: "555555",
  size: { name: 24, headline: 12, contacts: 10, meta: 10, bullet: 12 },
  /** The thick rule under the header, 8 pt under the contacts. */
  headerRule: { width: 2, color: "000000", padPt: 8 },
  /** Fixed points, not scaled with the font size, as the sheet was drawn. */
  space: { underName: 16, underHeadline: 2, underHeaderRule: 10, underHeading: 6, headingToRule: 6 },
  heading: {
    scale: 1,
    caps: true,
    tracking: MAX_TRACKING_EM,
    color: "34506E",
    // The rule beside the heading, after its text.
    shape: { kind: "side", rule: { width: 0.75, color: "34506E" }, gap: 6 / 11 } satisfies SideRule,
  } satisfies HeadingLook,
  separator: " · ",
} as const;

export const SIMPLE_LOOK = {
  ink: "000000",
  contactsColor: "444444",
  size: { name: 20, headline: 12, contacts: 10, meta: 10, bullet: 14 },
  heading: {
    scale: 1,
    caps: true,
    tracking: MAX_TRACKING_EM,
    // The rule 3 pt under the heading's text.
    below: { width: 0.5, color: "000000", padPt: 3 },
  } satisfies HeadingLook,
  /** Fixed points, not scaled with the font size, as the sheet was drawn. */
  space: { underName: 8, underHeadline: 2, underHeader: 12, underHeadingRule: 6 },
  separator: " · ",
} as const;
