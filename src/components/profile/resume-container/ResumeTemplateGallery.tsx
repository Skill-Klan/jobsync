"use client";
import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { PdfPreviewPane } from "@/components/pdf-export/PdfPreviewPane";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/i18n/client";
import {
  RESUME_TEMPLATE_DEFAULTS,
  type ResumeLayout,
} from "@/models/resumeExport.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import { coerceResumeLang } from "@/models/resumeLanguage.model";
import { useTemplateLabels } from "../export-pdf-dialog/ExportSettingsPanel";
import { useResumePdfPreview } from "./useResumePdfPreview";

// Resume builder R3 (owner 2026-12-09): every template, drawn on a made-up
// sample resume, so a template can be judged before a single field is filled
// in. Looking changes nothing; "Use this template" hands the choice back and
// the page saves it as the resume's own look.
export function ResumeTemplateGallery({
  open,
  onOpenChange,
  current,
  onChoose,
  language,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: ResumeLayout;
  onChoose: (template: ResumeLayout) => void;
  /** The resume's language: the sample's headings, dates and levels follow it (R7, D177). */
  language?: string | null;
}) {
  const t = useTranslations("profile");
  const labels = useTemplateLabels();
  const templates = Object.keys(labels) as ResumeLayout[];
  const [viewed, setViewed] = useState<ResumeLayout>(current);
  // Each opening starts on the resume's own template.
  useEffect(() => {
    if (open) setViewed(current);
  }, [open, current]);

  const sample = useMemo(() => ({ ...SAMPLE_RESUME, language: coerceResumeLang(language) }), [language]);
  const { blob, isGenerating, error } = useResumePdfPreview(
    sample,
    RESUME_TEMPLATE_DEFAULTS[viewed],
    open,
  );

  const choose = () => {
    onChoose(viewed);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90dvh] max-w-5xl flex-col gap-3 p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t("templateGallery.title")}</DialogTitle>
          <DialogDescription>{t("templateGallery.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 grid-rows-[8rem_1fr] gap-3 md:grid-cols-[15rem_1fr] md:grid-rows-1">
          <ul
            role="listbox"
            aria-label={t("templateGallery.list")}
            className="min-h-0 overflow-y-auto rounded-lg border p-1"
          >
            {templates.map((id) => (
              <li
                key={id}
                role="option"
                aria-selected={id === viewed}
                tabIndex={0}
                onClick={() => setViewed(id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setViewed(id);
                  }
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                  id === viewed && "bg-muted font-medium",
                )}
              >
                <span>{labels[id]}</span>
                {id === current && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Check className="h-3 w-3" aria-hidden />
                    {t("templateGallery.currentShort")}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <PdfPreviewPane
            className="min-h-0"
            blob={blob}
            isGenerating={isGenerating}
            hasError={!!error}
            canExport
            previewLabel={t("templateGallery.preview", { name: labels[viewed] })}
            emptyMessage={t("resumeExport.emptyMessage")}
          />
        </div>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <p className="text-xs text-muted-foreground">{t("templateGallery.sampleNote")}</p>
          {viewed === current ? (
            <p className="text-sm font-medium">{t("templateGallery.isCurrent")}</p>
          ) : (
            <Button onClick={choose}>{t("templateGallery.use")}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
