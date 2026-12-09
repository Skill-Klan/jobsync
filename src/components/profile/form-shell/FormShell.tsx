"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Check, Loader } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FormDialogFooter } from "@/components/FormDialogFooter";
import { useTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { AutosaveStatus } from "./useInlineAutosave";

// Where a resume form is shown. In a dialog (adding, or with «Шаблони
// резюме» off) as before; or in the page itself, under the section it edits,
// beside the live preview (resume builder R2b, owner 2026-12-09).
// The fields appear one commit after the editor opens: the form loads the
// entry in its own effect, which runs after its children's, and the rich-text
// editor takes its text only when it is created. (A dialog gets the same delay
// from its portal.)
function useAfterFirstCommit() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}

export function FormShell({
  inline,
  open,
  onOpenChange,
  title,
  description,
  dialogClassName,
  children,
}: {
  inline?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  dialogClassName?: string;
  children: ReactNode;
}) {
  const ready = useAfterFirstCommit();
  if (inline) {
    if (!open) return null;
    return (
      <section
        aria-label={typeof title === "string" ? title : undefined}
        className="rounded-lg border border-primary/40 bg-card p-3"
      >
        <h3 className="px-2 text-base font-semibold">{title}</h3>
        {description && <p className="px-2 text-sm text-muted-foreground">{description}</p>}
        {ready && children}
      </section>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("lg:max-h-screen overflow-y-scroll", dialogClassName)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

// Cancel / Save in a dialog; in the page, what happened to the last change
// and a Done button that saves what is left and closes the editor.
export function FormShellFooter({
  inline,
  onCancel,
  isPending,
  saveDisabled,
  autosave,
}: {
  inline?: boolean;
  onCancel: () => void;
  isPending: boolean;
  saveDisabled: boolean;
  autosave?: { status: AutosaveStatus; saveNow: () => Promise<boolean> };
}) {
  const t = useTranslations("profile");
  if (!inline || !autosave) {
    return <FormDialogFooter onCancel={onCancel} isPending={isPending} saveDisabled={saveDisabled} />;
  }
  const { status, saveNow } = autosave;
  return (
    <div className="md:col-span-2 mt-2 flex items-center justify-between gap-3">
      <p
        role="status"
        className={cn(
          "flex items-center gap-1.5 text-sm",
          status === "invalid" || status === "failed" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {status === "saving" && <Loader className="h-3.5 w-3.5 spinner" />}
        {status === "saved" && <Check className="h-3.5 w-3.5" />}
        {status === "idle" ? t("autosave.idle") : t(`autosave.${status}`)}
      </p>
      <Button
        type="button"
        onClick={async () => {
          if (await saveNow()) onCancel();
        }}
      >
        {t("autosave.done")}
      </Button>
    </div>
  );
}
