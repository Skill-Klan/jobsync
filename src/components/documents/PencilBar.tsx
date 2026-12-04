"use client";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n/client";
import type { PencilView } from "@/skillklan/documents/hub";
import type { PencilAction } from "@/skillklan/documents/protocol";

// Who edits a BPMN schema now (D122) and what this person may do about it (D158):
// take a free pencil, finish, ask the holder, or — holding it — hand it to the one
// who asked. The server decides; this only shows its answer.
export default function PencilBar({
  pencil,
  disabled,
  onAction,
}: {
  pencil: PencilView;
  disabled: boolean;
  onAction: (action: PencilAction) => void;
}) {
  const t = useTranslations("documents");
  const button = (action: PencilAction, variant: "default" | "outline" = "outline") => (
    <Button type="button" size="sm" variant={variant} disabled={disabled} onClick={() => onAction(action)}>
      {t(`bpmn.pencil.${action}`)}
    </Button>
  );
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm">
      <Pencil className="h-4 w-4 text-muted-foreground" aria-hidden />
      {!pencil.holder ? (
        <>
          <span>{t("bpmn.pencil.free")}</span>
          {button("take", "default")}
        </>
      ) : pencil.mine ? (
        <>
          <span>{t("bpmn.pencil.mine")}</span>
          {button("release")}
          {pencil.request && (
            <>
              <span className="font-medium text-amber-700 dark:text-amber-300">{t("bpmn.pencil.asks", { name: pencil.request })}</span>
              {button("give", "default")}
            </>
          )}
        </>
      ) : (
        <>
          <span>{t("bpmn.pencil.other", { name: pencil.holder })}</span>
          {pencil.requestMine ? (
            <span className="text-muted-foreground">{t("bpmn.pencil.asked", { name: pencil.holder })}</span>
          ) : (
            button("request")
          )}
        </>
      )}
    </div>
  );
}
