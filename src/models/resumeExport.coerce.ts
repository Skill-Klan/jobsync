import { clampNumericField, PDF_FONT_LABELS, type PdfFont } from "@/models/pdfExport.model";
import {
  defaultResumeExportSettings,
  RESUME_LAYOUT_LABELS,
  RESUME_NUMERIC_FIELDS,
  RESUME_TEMPLATE_DEFAULTS,
  type ResumeExportSettings,
  type ResumeLayout,
} from "@/models/resumeExport.model";
import { isCatalogTemplate } from "@/models/resumeCatalog.model";

// Plain module (no "use client"): the browser reads localStorage through it,
// and the server checks what a resume is asked to keep (saveResumeExportSettings).
// Rebuilt from a spread of the template's defaults, so a stored object can
// only ever contribute values — never extra keys, and never a missing one.
// With the «Шаблони резюме» switch off (allowCatalog false) a catalog template
// is not offered, so a stored one falls back to the default template.
export function coerceResumeExportSettings(
  stored: unknown,
  allowCatalog = true,
): ResumeExportSettings {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    return { ...defaultResumeExportSettings };
  }
  const raw = stored as Record<string, unknown>;

  // The template is read first (an own key only — `in` would also accept
  // "toString" from the prototype): every other field falls back to that
  // template's own default rather than to Simple's.
  const template =
    typeof raw.template === "string" &&
    Object.hasOwn(RESUME_LAYOUT_LABELS, raw.template) &&
    (allowCatalog || !isCatalogTemplate(raw.template))
      ? (raw.template as ResumeLayout)
      : defaultResumeExportSettings.template;
  const next = { ...RESUME_TEMPLATE_DEFAULTS[template] };

  if (typeof raw.font === "string" && raw.font in PDF_FONT_LABELS) {
    next.font = raw.font as PdfFont;
  }

  if (typeof raw.showPageNumbers === "boolean") {
    next.showPageNumbers = raw.showPageNumbers;
  }

  // Iterates the resume's own field list, never the merged spec table.
  // clampNumericField returns the passed fallback for anything that is not
  // a finite number, so a missing key needs no guard.
  for (const field of RESUME_NUMERIC_FIELDS) {
    next[field] = clampNumericField(
      field,
      raw[field],
      RESUME_TEMPLATE_DEFAULTS[template][field],
    );
  }

  return next;
}

// What a resume keeps (Resume.exportSettings, a JSON string): unreadable JSON
// counts as nothing kept.
export function parseStoredResumeLook(json: string | null | undefined): unknown {
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
