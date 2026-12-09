"use client";
import { Eye, PencilLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslations } from "@/i18n/client";
import {
  RESUME_FORM_PANEL_ID,
  RESUME_PREVIEW_PANEL_ID,
} from "./ResumeLivePreview";

export type ResumeMobileView = "form" | "preview";

// Resume builder R5, owner 2026-12-09 (D173): «вкладки Форма і Перегляд
// внизу». Below 1024 px, where the preview cannot sit beside the sections,
// it stays at the foot of the screen and swaps the sections for the PDF.
export function ResumeMobileTabs({
  view,
  onChange,
}: {
  view: ResumeMobileView;
  onChange: (view: ResumeMobileView) => void;
}) {
  const t = useTranslations("profile");
  const tabs = [
    { id: "form", label: t("resumeEditor.tabForm"), Icon: PencilLine, panel: RESUME_FORM_PANEL_ID },
    { id: "preview", label: t("resumeEditor.tabPreview"), Icon: Eye, panel: RESUME_PREVIEW_PANEL_ID },
  ] as const;
  return (
    <div
      role="tablist"
      aria-label={t("resumeEditor.tabs")}
      className="sticky bottom-0 z-10 -mx-1 mt-3 grid grid-cols-2 lg:hidden border-t bg-background pb-[env(safe-area-inset-bottom)]"
    >
      {tabs.map(({ id, label, Icon, panel }) => {
        const selected = view === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panel}
            onClick={() => onChange(id)}
            className={cn(
              "flex h-12 items-center justify-center gap-2 border-t-2 text-sm",
              selected
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
