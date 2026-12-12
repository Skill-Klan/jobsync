"use client";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useExportSettings } from "@/components/pdf-export/useExportSettings";
import { APP_CONSTANTS } from "@/lib/constants";
import {
  defaultResumeExportSettings,
  RESUME_TEMPLATE_DEFAULTS,
  type ResumeExportSettings,
} from "@/models/resumeExport.model";
import { isCatalogTemplate } from "@/models/resumeCatalog.model";
import {
  coerceResumeExportSettings,
  parseStoredResumeLook,
} from "@/models/resumeExport.coerce";
import type { Resume } from "@/models/profile.model";
import { useFeatures } from "@/context/FeaturesContext";
import { saveResumeExportSettings } from "@/actions/profile/resumeLook";
import { toastError } from "@/lib/toast";

export { coerceResumeExportSettings };

const KEY = APP_CONSTANTS.RESUME_EXPORT_SETTINGS_STORAGE_KEY;
// Steppers and sliders change the look several times a second.
const SAVE_DEBOUNCE_MS = 500;

// Module-level, as useExportSettings needs: its coerce is an effect dependency.
const coerceWithoutCatalog = (stored: unknown) =>
  coerceResumeExportSettings(stored, false);

// Reads on open, keeping the resume's own rule on top: picking a template
// re-seeds the rest, because each template's defaults are its own shipped
// literals and carrying the previous one's numbers across would silently
// restyle the template the user just chose. Page numbers are a preference,
// not a template literal, so they carry across. The letter has no template,
// so this rule stays here rather than moving into the shared hook.
//
// Given a resume, with «Шаблони резюме» on (resume builder R2), the look is
// the resume's own: read from Resume.exportSettings (the browser's last choice
// only while it has none) and saved back to it. Switched off, it stays the
// browser's, as before — nothing is written to the resume.
export function useResumeExportSettings(
  open: boolean,
  resume?: Pick<Resume, "id" | "exportSettings">,
) {
  const { resumeTemplates } = useFeatures();
  const ownLook = resumeTemplates && !!resume;

  // What the resume kept when the page opened. Read once: a refresh after a
  // save brings back what was sent, and must not overwrite a newer pick
  // still waiting out the debounce.
  const keptRef = useRef<unknown>(undefined);
  if (keptRef.current === undefined) {
    keptRef.current = parseStoredResumeLook(resume?.exportSettings);
  }
  const kept = ownLook ? keptRef.current : null;
  const baseCoerce = resumeTemplates ? coerceResumeExportSettings : coerceWithoutCatalog;
  const coerce = useMemo(
    () => (kept ? () => baseCoerce(kept) : baseCoerce),
    [kept, baseCoerce],
  );

  const { settings, setSettings, ready } = useExportSettings({
    storageKey: KEY,
    defaults: defaultResumeExportSettings,
    coerce,
    open,
  });

  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    p.send();
  }, []);
  // Leaving the page within the debounce still saves the last pick.
  useEffect(() => flush, [flush]);

  const saveToResume = (look: ResumeExportSettings) => {
    const resumeId = resume?.id;
    if (!ownLook || !resumeId) return;
    if (pending.current) clearTimeout(pending.current.timer);
    const send = () => {
      void saveResumeExportSettings(resumeId, look).then((result) => {
        if (!result.success) toastError(result.message);
      });
    };
    pending.current = { timer: setTimeout(flush, SAVE_DEBOUNCE_MS), send };
  };

  const update = (requested: ResumeExportSettings) => {
    // A page opened before the switch went off may still ask for one.
    const asked =
      !resumeTemplates && isCatalogTemplate(requested.template)
        ? coerceWithoutCatalog(requested)
        : requested;
    const next =
      asked.template === settings.template
        ? asked
        : {
            ...RESUME_TEMPLATE_DEFAULTS[asked.template],
            showPageNumbers: asked.showPageNumbers,
          };
    setSettings(next);
    saveToResume(next);
  };

  return {
    settings,
    setSettings: update,
    ready,
    reset: () => update({ ...RESUME_TEMPLATE_DEFAULTS[settings.template] }),
  };
}

export type ResumeLook = ReturnType<typeof useResumeExportSettings>;
