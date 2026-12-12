"use client";
import { triggerDownload } from "@/components/pdf-export/download";
import { toastError, toastLoading, toastSuccess } from "@/lib/toast";
import { useTranslations } from "@/i18n/client";
import type { Resume } from "@/models/profile.model";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import { canExportResume } from "./useResumePdfExport";

// The resume as a Word file (R6, D174): made in the browser and downloaded.
// Unlike the PDF it is not attached to the resume — the attachment is what
// the page previews and what goes out with an application, and that stays a PDF.
export function useResumeDocxExport(resume: Resume) {
  const t = useTranslations("profile");

  const handleExportDocx = async (settings: ResumeExportSettings) => {
    if (!canExportResume(resume)) {
      toastError(
        t("resumeExport.nothingToExportDescription"),
        t("pdfExport.nothingToExport"),
      );
      return;
    }
    // The dialog has closed and the Word library still has to load: on a slow
    // phone that is seconds, so say it is under way until the file is there.
    const id = toastLoading(t("docxExport.preparing"));
    try {
      // The Word library loads only when someone asks for a Word file.
      const { generateResumeDocxBlob } = await import("../resume-docx");
      const { blob, filename } = await generateResumeDocxBlob(resume, settings);
      triggerDownload(blob, filename);
      toastSuccess(t("pdfExport.savedToDownloads"), t("docxExport.exported"), { id });
    } catch (error) {
      // The error's kind only: a library's message or stack can quote the
      // text it failed on, which is the person's resume.
      console.error("[resume-docx] Word export failed:", error instanceof Error ? error.name : typeof error);
      toastError(t("docxExport.generateFailed"), undefined, { id });
    }
  };

  return { handleExportDocx };
}
