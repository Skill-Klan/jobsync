"use client";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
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
import { useTemplateLabels } from "../useTemplateLabels";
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
  // null = nothing looked at yet, so the resume's own template. Cleared on
  // every close: an opening starts on the current template from its very
  // first render — no row lit, "Use" offered or PDF drawn for the template
  // looked at last time.
  const [picked, setPicked] = useState<ResumeLayout | null>(null);
  // Also cleared when the page opens the gallery after closing it itself:
  // adjusted during render, so even that opening's first render is clean.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && picked !== null) setPicked(null);
  }
  const viewed = picked ?? current;
  const optionRefs = useRef(new Map<ResumeLayout, HTMLLIElement>());

  const changeOpen = (next: boolean) => {
    if (!next) setPicked(null);
    onOpenChange(next);
  };

  const sample = useMemo(() => ({ ...SAMPLE_RESUME, language: coerceResumeLang(language) }), [language]);
  const { blob, isGenerating, error, retry } = useResumePdfPreview(
    sample,
    RESUME_TEMPLATE_DEFAULTS[viewed],
    open,
  );

  const choose = () => {
    onChoose(viewed);
    changeOpen(false);
  };

  // A listbox is one Tab stop; the arrows, Home and End move through it, and
  // the template moved to is the one shown.
  const show = (id: ResumeLayout | undefined) => {
    if (!id) return;
    setPicked(id);
    const el = optionRefs.current.get(id);
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest" });
  };
  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const at = templates.indexOf(viewed);
    const target =
      e.key === "ArrowDown"
        ? templates[Math.min(at + 1, templates.length - 1)]
        : e.key === "ArrowUp"
          ? templates[Math.max(at - 1, 0)]
          : e.key === "Home"
            ? templates[0]
            : e.key === "End"
              ? templates[templates.length - 1]
              : undefined;
    if (!target) return;
    e.preventDefault();
    show(target);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        className="flex h-[90dvh] max-w-5xl flex-col gap-3 p-4 sm:p-6"
        // Opens on the resume's own row, focused and in view, rather than on
        // the first button in the dialog.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          show(current);
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("templateGallery.title")}</DialogTitle>
          <DialogDescription>{t("templateGallery.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 grid-rows-[8rem_1fr] gap-3 md:grid-cols-[15rem_1fr] md:grid-rows-1">
          <ul
            role="listbox"
            aria-label={t("templateGallery.list")}
            onKeyDown={onListKeyDown}
            className="min-h-0 overflow-y-auto rounded-lg border p-1"
          >
            {templates.map((id) => (
              <li
                key={id}
                ref={(el) => {
                  if (el) optionRefs.current.set(id, el);
                  else optionRefs.current.delete(id);
                }}
                role="option"
                aria-selected={id === viewed}
                tabIndex={id === viewed ? 0 : -1}
                onClick={() => show(id)}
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
            heading={labels[viewed]}
            onRetry={() => {
              retry();
              // The button goes away; focus returns to the template in view.
              optionRefs.current.get(viewed)?.focus();
            }}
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
