"use client";
import { useState, type ReactNode } from "react";
import { MessageSquarePlus, PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startCommentThread } from "@/actions/document-comment.actions";
import { useTranslations } from "@/i18n/client";
import { toastError } from "@/lib/toast";
import type { ThreadView } from "@/skillklan/documents/comments";
import CommentsPanel, { type Draft } from "./CommentsPanel";

// Comments on a BPMN schema's elements (owner 2026-12-04, D163–D166) around the
// schema itself: the panel on its right, «Сховати коментарі» for the whole width
// (D164); «Коментар до елемента» for the element picked in the schema (D163); a
// thread whose element is gone says so (D165). Replies, «Виправлено» and «no
// deleting» are the text's own (D166) — the same panel.

export type PickedElement = { id: string; name: string };

// How many open threads each element has — the badges on the schema.
export function openCountsByElement(threads: ThreadView[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const th of threads) {
    if (th.resolved || !th.elementId) continue;
    counts.set(th.elementId, (counts.get(th.elementId) ?? 0) + 1);
  }
  return counts;
}

type Props = {
  documentId: string;
  canResolve: boolean;
  threads: ThreadView[] | null;
  selected: PickedElement | null;
  // The element ids the schema has now; `null` — not drawn yet (nothing is «gone»).
  presentIds: Set<string> | null;
  activeId: string | null;
  onSelectThread: (id: string) => void;
  onChanged: () => void;
  children: ReactNode;
};

export default function SchemaComments({
  documentId,
  canResolve,
  threads,
  selected,
  presentIds,
  activeId,
  onSelectThread,
  onChanged,
  children,
}: Props) {
  const t = useTranslations("documents");
  const [hidden, setHidden] = useState(false);
  const [draft, setDraft] = useState<(Draft & { elementId: string }) | null>(null);
  const open = (threads ?? []).filter((th) => !th.resolved).length;
  const gone = new Set(
    presentIds ? (threads ?? []).flatMap((th) => (th.elementId && !presentIds.has(th.elementId) ? [th.elementId] : [])) : [],
  );

  const startDraft = () => {
    if (!selected) return;
    setHidden(false);
    setDraft({ id: crypto.randomUUID(), quote: selected.name || selected.id, elementId: selected.id });
  };
  const submitDraft = async (body: string) => {
    if (!draft) return false;
    const result = await startCommentThread(documentId, draft.id, body, draft.quote, draft.elementId).catch(() => null);
    if (!result?.success) {
      toastError(result?.message);
      return false;
    }
    setDraft(null);
    onChanged();
    return true;
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {selected ? (
          <Button type="button" size="sm" variant="outline" onClick={startDraft} disabled={!!draft}>
            <MessageSquarePlus className="mr-1 h-4 w-4" aria-hidden />
            {t("bpmn.comments.start")}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t("bpmn.comments.hint")}</p>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={() => setHidden((h) => !h)}>
          {hidden ? (
            <PanelRightOpen className="mr-1 h-4 w-4" aria-hidden />
          ) : (
            <PanelRightClose className="mr-1 h-4 w-4" aria-hidden />
          )}
          {hidden ? t("bpmn.comments.show", { count: open }) : t("bpmn.comments.hide")}
        </Button>
      </div>
      <div className={hidden ? "" : "grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]"}>
        <div className="min-w-0">{children}</div>
        {!hidden && (
          <CommentsPanel
            documentId={documentId}
            canResolve={canResolve}
            threads={threads}
            activeId={activeId}
            onSelect={onSelectThread}
            onChanged={onChanged}
            draft={draft}
            onSubmitDraft={submitDraft}
            onCancelDraft={() => setDraft(null)}
            goneElements={gone}
          />
        )}
      </div>
    </div>
  );
}
