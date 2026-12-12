"use client";
import { useEffect, useState } from "react";
import { PdfPreviewPane } from "@/components/pdf-export/PdfPreviewPane";
import type { Resume } from "@/models/profile.model";
import { useTranslations } from "@/i18n/client";
import { ResumeTemplateSelect } from "../export-pdf-dialog/ExportSettingsPanel";
import { canExportResume } from "./useResumePdfExport";
import { useResumePdfPreview } from "./useResumePdfPreview";
import type { ResumeLook } from "./useResumeExportSettings";

// Resume builder R2 (owner 2026-12-09): the resume as a PDF beside the
// sections, in the chosen template, redrawn after every save, on a screen
// ≥ 1024 px (§6 of the plan). Narrower, R5 (D173) puts it behind a "Preview"
// tab instead, and draws it only while that tab is open — react-pdf is heavy
// for a phone.
const WIDE = "(min-width: 1024px)";
export const RESUME_PREVIEW_PANEL_ID = "resume-preview-panel";
export const RESUME_FORM_PANEL_ID = "resume-form-panel";

export function useWideScreen(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    // Absent in some embedded and test environments: then no preview.
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(WIDE);
    setWide(query.matches);
    const onChange = (e: MediaQueryListEvent) => setWide(e.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return wide;
}

export function ResumeLivePreview({
  resume,
  look,
  wide,
  tabOpen = false,
}: {
  resume: Resume;
  look: ResumeLook;
  wide: boolean;
  /** Narrow screen: the "Preview" tab is chosen (R5). */
  tabOpen?: boolean;
}) {
  const t = useTranslations("profile");
  const shown = wide || tabOpen;
  const { blob, isGenerating, error } = useResumePdfPreview(
    resume,
    look.settings,
    shown && look.ready,
  );
  if (!shown) return null;

  return (
    <aside
      id={wide ? undefined : RESUME_PREVIEW_PANEL_ID}
      role={wide ? undefined : "tabpanel"}
      aria-label={t("resumeEditor.livePreview")}
      className={
        wide
          ? "sticky top-4 flex h-[calc(100dvh-6rem)] min-h-[28rem] flex-col gap-2 rounded-lg border bg-muted/30 p-3"
          : "flex h-[calc(100dvh-12rem)] min-h-[24rem] flex-col gap-2 rounded-lg border bg-muted/30 p-2"
      }
    >
      <div className="rounded-lg border bg-background">
        <ResumeTemplateSelect
          id="resume-editor-template"
          settings={look.settings}
          onChange={look.setSettings}
        />
      </div>
      <PdfPreviewPane
        className="flex-1"
        blob={blob}
        isGenerating={isGenerating}
        hasError={!!error}
        canExport={canExportResume(resume)}
        previewLabel={t("resumeEditor.livePreview")}
        emptyMessage={t("resumeExport.emptyMessage")}
      />
    </aside>
  );
}
