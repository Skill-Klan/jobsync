"use client";
import { useState, useTransition } from "react";
import { Check, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteComment, replyToComment, setCommentResolved } from "@/actions/document-comment.actions";
import { useFormatDate, useTranslations } from "@/i18n/client";
import { DATE_PATTERNS } from "@/i18n/dates";
import { toastError } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { CommentView, ThreadView } from "@/skillklan/documents/comments";

// The comments of one document (D134–D137): open threads first, the resolved
// ones behind «Закриті». Everyone replies; a mentor marks «Виправлено» and opens
// again; each deletes only their own. A new thread's composer is shown here
// while the fragment it is about is selected in the editor.

export type Draft = { id: string; quote: string };

type Props = {
  documentId: string;
  canResolve: boolean;
  threads: ThreadView[] | null;
  activeId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => void;
  draft: Draft | null;
  onSubmitDraft: (body: string) => Promise<boolean>;
  onCancelDraft: () => void;
};

export default function CommentsPanel(props: Props) {
  const t = useTranslations("documents");
  const [showResolved, setShowResolved] = useState(false);
  const open = props.threads?.filter((th) => !th.resolved) ?? [];
  const resolved = props.threads?.filter((th) => th.resolved) ?? [];
  return (
    <aside aria-labelledby="comments-title" className="space-y-3">
      <h2 id="comments-title" className="text-base font-semibold">
        {t("comments.title")}
      </h2>
      {props.draft && (
        <DraftComposer draft={props.draft} onSubmit={props.onSubmitDraft} onCancel={props.onCancelDraft} />
      )}
      {props.threads === null ? (
        <p role="alert" className="text-sm text-destructive">
          {t("comments.loadFailed")}
        </p>
      ) : open.length === 0 && !props.draft ? (
        <p className="text-sm text-muted-foreground">
          {resolved.length > 0 ? t("comments.noOpen") : t("comments.empty")}
        </p>
      ) : null}
      {open.map((thread) => (
        <Thread key={thread.id} thread={thread} {...props} />
      ))}
      {resolved.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => setShowResolved((v) => !v)}>
          {showResolved ? t("comments.hideResolved") : t("comments.showResolved", { count: resolved.length })}
        </Button>
      )}
      {showResolved && resolved.map((thread) => <Thread key={thread.id} thread={thread} {...props} />)}
    </aside>
  );
}

function DraftComposer({
  draft,
  onSubmit,
  onCancel,
}: {
  draft: Draft;
  onSubmit: (body: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const t = useTranslations("documents");
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-2 rounded-md border border-primary/50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          if (await onSubmit(body)) setBody("");
        });
      }}
    >
      <blockquote className="border-l-2 pl-2 text-sm italic text-muted-foreground line-clamp-3">{draft.quote}</blockquote>
      <Textarea
        aria-label={t("comments.placeholder")}
        placeholder={t("comments.placeholder")}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        autoFocus
        rows={3}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending || body.trim().length === 0}>
          {t("comments.submit")}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          {t("comments.cancel")}
        </Button>
      </div>
    </form>
  );
}

function Thread({ thread, documentId, canResolve, activeId, onSelect, onChanged }: Props & { thread: ThreadView }) {
  const t = useTranslations("documents");
  const [reply, setReply] = useState("");
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<{ success: boolean; message?: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await action();
      if (!result.success) toastError(result.message);
      else after?.();
      onChanged();
    });
  return (
    <section
      aria-label={thread.quote ?? t("comments.title")}
      data-thread-id={thread.id}
      onClick={() => onSelect(thread.id)}
      className={cn(
        "space-y-2 rounded-md border p-3 text-sm",
        activeId === thread.id && "border-primary ring-1 ring-primary",
        thread.resolved && "opacity-70",
      )}
    >
      {thread.quote && (
        <blockquote className="border-l-2 border-yellow-500 pl-2 italic text-muted-foreground line-clamp-2">
          {thread.quote}
        </blockquote>
      )}
      {thread.resolved && <p className="text-xs font-medium text-muted-foreground">{t("comments.resolvedLabel")}</p>}
      <Comment comment={thread} onDelete={() => run(() => deleteComment(documentId, thread.id))} pending={pending} />
      {thread.replies.map((r) => (
        <div key={r.id} className="border-l pl-3">
          <Comment comment={r} onDelete={() => run(() => deleteComment(documentId, r.id))} pending={pending} />
        </div>
      ))}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => replyToComment(documentId, thread.id, reply), () => setReply(""));
        }}
      >
        <Textarea
          aria-label={t("comments.replyPlaceholder")}
          placeholder={t("comments.replyPlaceholder")}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={1}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="outline" disabled={pending || reply.trim().length === 0}>
            {t("comments.reply")}
          </Button>
          {canResolve &&
            (thread.resolved ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => run(() => setCommentResolved(documentId, thread.id, false))}
              >
                <RotateCcw className="mr-1 h-4 w-4" aria-hidden />
                {t("comments.reopen")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => run(() => setCommentResolved(documentId, thread.id, true))}
              >
                <Check className="mr-1 h-4 w-4" aria-hidden />
                {t("comments.resolve")}
              </Button>
            ))}
        </div>
      </form>
    </section>
  );
}

function Comment({ comment, onDelete, pending }: { comment: CommentView; onDelete: () => void; pending: boolean }) {
  const t = useTranslations("documents");
  const formatDate = useFormatDate();
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{comment.deleted ? "" : comment.authorName}</span>
        <span className="text-xs text-muted-foreground">{formatDate(comment.createdAt, DATE_PATTERNS.dateTime)}</span>
      </div>
      {comment.deleted ? (
        <p className="italic text-muted-foreground">{t("comments.deleted")}</p>
      ) : (
        <p className="whitespace-pre-wrap break-words">{comment.body}</p>
      )}
      {comment.mine && !comment.deleted && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs text-muted-foreground"
          disabled={pending}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <Trash2 className="mr-1 h-3 w-3" aria-hidden />
          {t("comments.delete")}
        </Button>
      )}
    </div>
  );
}
