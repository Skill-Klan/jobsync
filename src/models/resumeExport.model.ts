import type { NumericSetting, PdfFont } from "./pdfExport.model";
import {
  RESUME_CATALOG,
  catalogDefaults,
  type CatalogTemplateId,
} from "./resumeCatalog.model";

// The two original sheets keep their keys — people's saved settings hold
// them — and the catalog's thirty follow in rank order.
export type ResumeLayout = "simple" | "professional" | CatalogTemplateId;

export const RESUME_LAYOUT_LABELS = {
  simple: "Simple",
  professional: "Professional",
  ...Object.fromEntries(RESUME_CATALOG.map((t) => [t.id, t.name.en])),
} as Record<ResumeLayout, string>;

// The explicit list the resume's coercion iterates. Iterating the merged
// PDF_NUMERIC_SETTINGS table instead would write paragraphSpacing into a
// resume settings object, where nothing reads it and everything carries it.
export const RESUME_NUMERIC_FIELDS = [
  "fontSize",
  "lineHeight",
  "marginVertical",
  "marginHorizontal",
  "sectionSpacing",
  "entrySpacing",
] as const satisfies readonly NumericSetting[];

export type ResumeNumericSetting = (typeof RESUME_NUMERIC_FIELDS)[number];

export interface ResumeExportSettings {
  template: ResumeLayout;
  font: PdfFont;
  fontSize: number;
  lineHeight: number;
  marginVertical: number;
  marginHorizontal: number;
  sectionSpacing: number;
  entrySpacing: number;
  showPageNumbers: boolean;
}

// Each template's own literals, so building its styles at its own defaults
// is identity — the settings only ever move a template off what it shipped.
export const RESUME_TEMPLATE_DEFAULTS: Record<
  ResumeLayout,
  ResumeExportSettings
> = {
  simple: {
    template: "simple",
    font: "helvetica",
    fontSize: 11,
    // R4 (2026-12-09): a junior's resume on one page.
    lineHeight: 1.3,
    marginVertical: 40,
    marginHorizontal: 48,
    sectionSpacing: 6,
    entrySpacing: 8,
    showPageNumbers: true,
  },
  professional: {
    template: "professional",
    font: "helvetica",
    fontSize: 11,
    // One column since R4 (2026-12-09): tighter lines and gaps keep a
    // junior's resume on one page.
    lineHeight: 1.3,
    marginVertical: 36,
    marginHorizontal: 44,
    sectionSpacing: 10,
    entrySpacing: 8,
    showPageNumbers: true,
  },
  ...(Object.fromEntries(
    RESUME_CATALOG.map((t) => [t.id, { template: t.id, ...catalogDefaults(t) }]),
  ) as Record<CatalogTemplateId, ResumeExportSettings>),
};

export const defaultResumeExportSettings = RESUME_TEMPLATE_DEFAULTS.simple;
