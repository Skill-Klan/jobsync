"use client";

import { useState } from "react";
import { FileText, FileType2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { PdfExportDialog } from "@/components/pdf-export/PdfExportDialog";
import type { Resume } from "@/models/profile.model";
import { settingsKey } from "@/models/pdfExport.model";
import {
  RESUME_TEMPLATE_DEFAULTS,
  type ResumeExportSettings,
} from "@/models/resumeExport.model";
import { ExportSettingsPanel } from "./export-pdf-dialog/ExportSettingsPanel";
import { canExportResume } from "./resume-container/useResumePdfExport";
import {
  useResumeExportSettings,
  type ResumeLook,
} from "./resume-container/useResumeExportSettings";
import { useResumePdfPreview } from "./resume-container/useResumePdfPreview";
import { useTranslations } from "@/i18n/client";

type ExportPdfDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resume: Resume;
  onExport: (
    settings: ResumeExportSettings,
    prepared?: { blob: Blob; filename: string } | null,
  ) => void;
  // The resume's own look, shared with the live preview beside the resume
  // (resume builder R2). Without it the dialog keeps the browser's last choice.
  look?: ResumeLook;
  // Word as well as PDF (R6, D174) — given only while «Шаблони резюме» is on.
  onExportDocx?: (settings: ResumeExportSettings) => void;
};

type FileFormat = "pdf" | "docx";
// Format names, the same in every language.
const FORMAT_LABELS: Record<FileFormat, string> = { pdf: "PDF", docx: "Word" };

export function ExportPdfDialog({
  open,
  onOpenChange,
  resume,
  onExport,
  look,
  onExportDocx,
}: ExportPdfDialogProps) {
  const t = useTranslations("profile");
  const own = useResumeExportSettings(open && !look);
  const { settings, setSettings, ready, reset } = look ?? own;
  const isDefault =
    settingsKey(settings) ===
    settingsKey(RESUME_TEMPLATE_DEFAULTS[settings.template]);

  // 0 until the preview has drawn, so the toggle is never locked on a guess.
  const [pageCount, setPageCount] = useState(0);
  const [fileFormat, setFileFormat] = useState<FileFormat>("pdf");
  const word = !!onExportDocx && fileFormat === "docx";

  const canExport = canExportResume(resume);
  const { blob, filename, isGenerating, error } = useResumePdfPreview(
    resume,
    settings,
    open && ready,
  );

  return (
    <PdfExportDialog
      open={open}
      onOpenChange={onOpenChange}
      title={word ? t("docxExport.title") : t("pdfExport.title")}
      description={word ? t("docxExport.description") : t("pdfExport.description")}
      previewLabel={t("resumeExport.previewLabel")}
      emptyMessage={t("resumeExport.emptyMessage")}
      blob={blob}
      filename={filename}
      isGenerating={isGenerating}
      hasError={!!error}
      canExport={canExport}
      onPageCountChange={setPageCount}
      onExport={(prepared) =>
        word ? onExportDocx(settings) : onExport(settings, prepared)
      }
      exportLabel={word ? t("docxExport.download") : undefined}
      exportUsesPreview={!word}
      settingsPanel={
        <>
          {onExportDocx && (
            <FormatChoice
              value={fileFormat}
              onChange={setFileFormat}
              label={t("docxExport.format")}
              hint={
                word
                  ? // Word has no Inter; Tinos and Cousine match Times New Roman and Courier New.
                    [t("docxExport.hint"), settings.font === "helvetica" ? t("docxExport.fontHint") : null]
                  : null
              }
            />
          )}
          <ExportSettingsPanel
          settings={settings}
          onChange={setSettings}
          onReset={reset}
          isDefault={isDefault}
          singlePage={pageCount === 1}
          />
        </>
      }
    />
  );
}

function FormatChoice({
  value,
  onChange,
  label,
  hint,
}: {
  value: FileFormat;
  onChange: (value: FileFormat) => void;
  label: string;
  hint: (string | null)[] | null;
}) {
  return (
    <div className="mb-3 flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label={label}
        className="grid grid-cols-2 rounded-md border p-0.5"
      >
        {(Object.keys(FORMAT_LABELS) as FileFormat[]).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={value === f}
            onClick={() => onChange(f)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-sm px-3 py-1.5 text-sm transition-colors",
              value === f
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            {f === "pdf" ? (
              <FileText className="h-4 w-4" aria-hidden />
            ) : (
              <FileType2 className="h-4 w-4" aria-hidden />
            )}
            {FORMAT_LABELS[f]}
          </button>
        ))}
      </div>
      {hint?.filter(Boolean).map((line) => (
        <p key={line} className="text-xs text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}
