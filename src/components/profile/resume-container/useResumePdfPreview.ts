"use client";
import { useCallback, useMemo } from "react";
import { usePdfPreview } from "@/components/pdf-export/usePdfPreview";
import type { Resume } from "@/models/profile.model";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import { canExportResume } from "./useResumePdfExport";

export function useResumePdfPreview(
  resume: Resume,
  settings: ResumeExportSettings,
  open: boolean,
) {
  // The dynamic import stays here, so the shared hook never pulls
  // @react-pdf/renderer into its own chunk.
  const generate = useCallback(
    async (next: ResumeExportSettings) => {
      const { generateResumePdfBlob } = await import("../resume-pdf");
      return generateResumePdfBlob(resume, next);
    },
    [resume],
  );

  // Every save refreshes the page with a new resume object; its content, not
  // its identity, decides whether the PDF has to be drawn again.
  const revision = useMemo(() => contentHash(JSON.stringify(resume)), [resume]);

  return usePdfPreview(generate, settings, open && canExportResume(resume), revision);
}

// FNV-1a over the UTF-16 units: short and stable, not a security hash.
function contentHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + ":" + text.length;
}
