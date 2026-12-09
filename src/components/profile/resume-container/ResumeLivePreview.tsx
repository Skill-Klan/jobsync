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
// sections, in the chosen template, redrawn after every save. Desktop only
// (≥ 1024 px, §6 of the plan); the phone gets its own flow in R5. Below that
// width nothing is drawn at all — react-pdf is heavy for a phone.
const WIDE = "(min-width: 1024px)";

function useWideScreen(): boolean {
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
}: {
  resume: Resume;
  look: ResumeLook;
}) {
  const t = useTranslations("profile");
  const wide = useWideScreen();
  const { blob, isGenerating, error } = useResumePdfPreview(
    resume,
    look.settings,
    wide && look.ready,
  );
  if (!wide) return null;

  return (
    <aside
      aria-label={t("resumeEditor.livePreview")}
      className="sticky top-4 flex h-[calc(100dvh-6rem)] min-h-[28rem] flex-col gap-2 rounded-lg border bg-muted/30 p-3"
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
