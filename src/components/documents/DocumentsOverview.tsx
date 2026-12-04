"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FileText, Plus, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createDocument, createOwnDocument, restoreDocument } from "@/actions/document.actions";
import { useFormatDate, useTranslations } from "@/i18n/client";
import { DATE_PATTERNS } from "@/i18n/dates";
import { toastError, toastSuccess } from "@/lib/toast";
import { DOCUMENT_KINDS, TITLE_MAX, type DocumentKind } from "@/skillklan/documents/protocol";
import type { DocumentSummary, DocumentsOverview as Overview, TrashedDocument } from "@/skillklan/documents/list";

// The «Документи» page (D119–D126, stage 1): a student's own documents, and for
// a mentor each of their students with «Новий документ».

function DocumentList({ documents }: { documents: DocumentSummary[] }) {
  const t = useTranslations("documents");
  const formatDate = useFormatDate();
  return (
    <ul className="divide-y rounded-md border">
      {documents.map((doc) => (
        <li key={doc.id}>
          <Link
            href={`/dashboard/documents/${doc.id}`}
            className="flex items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2"
          >
            {doc.kind === "bpmn" ? (
              <Workflow className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span className="min-w-0 flex-1 truncate font-medium">{doc.title}</span>
            {doc.kind === "bpmn" && (
              <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t("kind.bpmn")}</span>
            )}
            <span className="shrink-0 text-sm text-muted-foreground">
              {t("updated", { date: formatDate(doc.updatedAt, DATE_PATTERNS.dateTime) })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Who a new document is for: a student of this mentor, or the person themself.
type Target = { kind: "student"; userId: number; name: string } | { kind: "own" };

function CreateDialog({ target, onClose }: { target: Target | null; onClose: () => void }) {
  const t = useTranslations("documents");
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<DocumentKind>("text");
  const [pending, startTransition] = useTransition();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!target) return;
    startTransition(async () => {
      const result =
        target.kind === "own" ? await createOwnDocument(title, kind) : await createDocument(target.userId, title, kind);
      if (!result.success) {
        toastError(result.message);
        return;
      }
      setTitle("");
      setKind("text");
      onClose();
      router.push(`/dashboard/documents/${result.data.id}`);
    });
  };
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t("create.title")}</DialogTitle>
            <DialogDescription>
              {target?.kind === "student" ? t("create.for", { name: target.name }) : t("create.own")}
            </DialogDescription>
          </DialogHeader>
          {/* D154: a text written together, or a BPMN schema edited by one at a time. */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("create.kind")}</legend>
            <div className="flex flex-wrap gap-4">
              {DOCUMENT_KINDS.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="document-kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                  {t(`kind.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="document-title">{t("create.label")}</Label>
            <Input
              id="document-title"
              value={title}
              maxLength={TITLE_MAX}
              placeholder={t("create.placeholder")}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("create.cancel")}
            </Button>
            <Button type="submit" disabled={pending || title.trim().length === 0}>
              {t("create.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// «Кошик» (D161): what this person deleted — when, and when it is gone for good —
// with «Відновити». Nothing in it — no section.
function Trash({ items }: { items: TrashedDocument[] }) {
  const t = useTranslations("documents");
  const formatDate = useFormatDate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const restore = (id: string) =>
    startTransition(async () => {
      const result = await restoreDocument(id).catch(() => null);
      if (!result?.success) {
        toastError(result?.message);
        return;
      }
      toastSuccess(t("trash.restored"));
      router.refresh();
    });
  return (
    <section className="space-y-3" aria-labelledby="documents-trash">
      <div className="space-y-1">
        <h2 id="documents-trash" className="text-lg font-semibold">
          {t("trash.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("trash.hint", { days: 30 })}</p>
      </div>
      <ul className="divide-y rounded-md border">
        {items.map((doc) => (
          <li key={doc.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 truncate font-medium text-muted-foreground">{doc.title}</span>
            <span className="text-sm text-muted-foreground">
              {t("trash.deletedAt", { date: formatDate(doc.deletedAt, DATE_PATTERNS.date) })} ·{" "}
              {t("trash.goneAt", { date: formatDate(doc.goneAt, DATE_PATTERNS.date) })}
            </span>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => restore(doc.id)}>
              {t("trash.restore")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function DocumentsOverview({ overview, trash = [] }: { overview: Overview; trash?: TrashedDocument[] }) {
  const t = useTranslations("documents");
  const [creatingFor, setCreatingFor] = useState<Target | null>(null);
  const isMentor = overview.students !== null;
  const showOwn = !isMentor || overview.own.length > 0;
  return (
    <div className="space-y-10">
      <p className="text-muted-foreground">{t("description")}</p>

      {isMentor && (
        <section className="space-y-4" aria-labelledby="documents-mentor">
          <h2 id="documents-mentor" className="text-lg font-semibold">
            {t("mentor.title")}
          </h2>
          {overview.students === "failed" ? (
            <p role="alert" className="text-sm text-destructive">
              {t("mentor.listFailed")}
            </p>
          ) : overview.students!.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("mentor.noStudents")}</p>
          ) : (
            <div className="space-y-6">
              {(overview.students as Exclude<Overview["students"], "failed" | null>).map((student) => (
                <div key={student.userId} className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-medium">{student.name}</h3>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setCreatingFor({ kind: "student", userId: student.userId, name: student.name })}
                    >
                      <Plus className="mr-1 h-4 w-4" aria-hidden />
                      {t("mentor.create")}
                    </Button>
                  </div>
                  {student.documents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("mentor.noDocuments")}</p>
                  ) : (
                    <DocumentList documents={student.documents} />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showOwn && (
        <section className="space-y-4" aria-labelledby="documents-own">
          <div className="flex items-center justify-between gap-3">
            <h2 id="documents-own" className="text-lg font-semibold">
              {t("student.title")}
            </h2>
            <Button size="sm" variant="outline" onClick={() => setCreatingFor({ kind: "own" })}>
              <Plus className="mr-1 h-4 w-4" aria-hidden />
              {t("mentor.create")}
            </Button>
          </div>
          {overview.own.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("student.empty")}</p>
          ) : (
            <DocumentList documents={overview.own} />
          )}
        </section>
      )}

      {trash.length > 0 && <Trash items={trash} />}

      <CreateDialog target={creatingFor} onClose={() => setCreatingFor(null)} />
    </div>
  );
}
