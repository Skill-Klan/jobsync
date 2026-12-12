"use client";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import { RESUME_CATALOG } from "@/models/resumeCatalog.model";
import { useLocale, useTranslations } from "@/i18n/client";
import { useFeatures } from "@/context/FeaturesContext";

// Same keys and order as RESUME_LAYOUT_LABELS; the names follow the language.
// Catalog names are proper names kept with the catalog — several read the
// same in both languages, which the messages' parity test refuses. The
// catalog is offered only with the «Шаблони резюме» switch on.
export function useTemplateLabels() {
  const t = useTranslations("profile");
  const locale = useLocale();
  const { resumeTemplates } = useFeatures();
  return {
    simple: t("resumeExport.templates.simple"),
    professional: t("resumeExport.templates.professional"),
    ...Object.fromEntries(
      (resumeTemplates ? RESUME_CATALOG : []).map((tpl) => [tpl.id, locale === "uk" ? tpl.name.uk : tpl.name.en]),
    ),
  } as Record<ResumeExportSettings["template"], string>;
}
