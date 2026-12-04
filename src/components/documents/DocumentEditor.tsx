"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCursor from "@tiptap/extension-collaboration-cursor";
import {
  ArrowLeft,
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  MessageSquarePlus,
  Minus,
  Pencil,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { Toggle } from "@/components/ui/toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { renameDocument } from "@/actions/document.actions";
import { listDocumentComments, startCommentThread } from "@/actions/document-comment.actions";
import { useTranslations } from "@/i18n/client";
import { toastError } from "@/lib/toast";
import { TITLE_MAX } from "@/skillklan/documents/protocol";
import type { ThreadView } from "@/skillklan/documents/comments";
import { DocumentSync, type SyncState } from "./documentSync";
import { CommentMark } from "./commentMark";
import CommentsPanel, { type Draft } from "./CommentsPanel";
import DeleteDocumentButton from "./DeleteDocumentButton";
import TableTools, { TABLE_EXTENSIONS } from "./tables";

// One shared document (D119–D126): the editor, who is in it, and how saving
// stands. The text lives in a Y.Doc that DocumentSync keeps in step with the
// server; TipTap edits it through the Collaboration extension, and the others'
// cursors come through CollaborationCursor. Comments (D134–D137) are stored on
// the server; the editor only marks their fragments (CommentMark) and shows the
// open ones.

const COLORS = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed", "#0891b2", "#ca8a04", "#dc2626"];

export function colorFor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

type Props = {
  id: string;
  title: string;
  userName: string;
  // The mentor sees whose document it is; the student — null.
  studentName: string | null;
  // Only a mentor marks a comment «Виправлено» (D136).
  role: "student" | "mentor";
  // Opened right under a homework in the study plan (D149): the homework's name is
  // already above it — no «До документів», no title line.
  embedded?: boolean;
  // «Видалити» for whoever may delete it (D160, D162).
  canDelete?: boolean;
};

type Session = { doc: Y.Doc; awareness: Awareness; sync: DocumentSync };

export default function DocumentEditor({ id, title, userName, studentName, role, embedded = false, canDelete = false }: Props) {
  const t = useTranslations("documents");
  const [session, setSession] = useState<Session | null>(null);
  const [sync, setSync] = useState<SyncState>({ status: "connecting", synced: false });

  useEffect(() => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const connection = new DocumentSync(id, doc, awareness, setSync);
    connection.start();
    setSession({ doc, awareness, sync: connection });
    return () => {
      connection.stop();
      awareness.destroy();
      doc.destroy();
      setSession(null);
    };
  }, [id]);

  return (
    <div className="space-y-4">
      {!embedded && (
        <>
          <Link
            href="/dashboard/documents"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {t("editor.back")}
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TitleLine id={id} title={title} />
            {canDelete && <DeleteDocumentButton id={id} />}
          </div>
          {studentName && <p className="text-sm text-muted-foreground">{t("editor.of", { name: studentName })}</p>}
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {session ? <Presence awareness={session.awareness} /> : <span />}
        <SyncLine state={sync} />
      </div>
      {session ? (
        <CollaborativeEditor
          key={id}
          documentId={id}
          session={session}
          userName={userName}
          canResolve={role === "mentor"}
          editable={sync.synced && sync.status !== "closed"}
        />
      ) : (
        <p className="text-muted-foreground">{t("editor.loading")}</p>
      )}
    </div>
  );
}

export function TitleLine({ id, title }: { id: string; title: string }) {
  const t = useTranslations("documents");
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [shown, setShown] = useState(title);
  const [pending, startTransition] = useTransition();
  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold break-words">{shown}</h1>
        <Button variant="ghost" size="icon" aria-label={t("editor.rename")} onClick={() => setEditing(true)}>
          <Pencil className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    );
  }
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await renameDocument(id, value);
      if (!result.success) {
        toastError(result.message);
        return;
      }
      setShown(value.replace(/\s+/g, " ").trim());
      setEditing(false);
    });
  };
  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={t("editor.rename")}
        value={value}
        maxLength={TITLE_MAX}
        onChange={(e) => setValue(e.target.value)}
        className="max-w-xl"
        autoFocus
      />
      <Button type="submit" size="sm" disabled={pending || value.trim().length === 0}>
        {t("editor.renameSave")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          setValue(shown);
          setEditing(false);
        }}
      >
        {t("editor.renameCancel")}
      </Button>
    </form>
  );
}

export function Presence({ awareness }: { awareness: Awareness }) {
  const t = useTranslations("documents");
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    const update = () => {
      const others = new Set<string>();
      awareness.getStates().forEach((state, clientId) => {
        if (clientId === awareness.clientID) return;
        const name = (state as { user?: { name?: unknown } }).user?.name;
        if (typeof name === "string" && name) others.add(name);
      });
      setNames([...others]);
    };
    update();
    awareness.on("change", update);
    return () => awareness.off("change", update);
  }, [awareness]);
  return (
    <p className="text-muted-foreground">
      {t("editor.here")} <span className="text-foreground">{[t("editor.you"), ...names].join(", ")}</span>
    </p>
  );
}

export function SyncLine({ state }: { state: SyncState }) {
  const t = useTranslations("documents");
  const alert = state.status === "offline" || state.status === "closed";
  return (
    <p role={alert ? "alert" : "status"} className={alert ? "text-destructive" : "text-muted-foreground"}>
      {t(`editor.status.${state.status}`)}
    </p>
  );
}

// A comment's own mark, and only it, off the text (the thread was not saved,
// or the composer was cancelled).
function removeCommentMark(editor: Editor, id: string) {
  const type = editor.schema.marks.comment;
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    const mark = node.marks.find((m) => m.type === type && m.attrs.id === id);
    if (mark) tr.removeMark(pos, pos + node.nodeSize, mark);
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

function CollaborativeEditor({
  documentId,
  session,
  userName,
  canResolve,
  editable,
}: {
  documentId: string;
  session: Session;
  userName: string;
  canResolve: boolean;
  editable: boolean;
}) {
  const t = useTranslations("documents");
  const [threads, setThreads] = useState<ThreadView[] | null>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const editorBox = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const result = await listDocumentComments(documentId);
    setThreads(result.success ? result.data : null);
  }, [documentId]);

  // Loaded now, and again whenever the stream says the comments changed.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    session.sync.onComments = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 150);
    };
    void load();
    return () => {
      session.sync.onComments = null;
      if (timer) clearTimeout(timer);
    };
  }, [session, load]);

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: false,
      extensions: [
        // Collaboration brings its own undo (only this person's edits).
        StarterKit.configure({ history: false }),
        Collaboration.configure({ document: session.doc }),
        CollaborationCursor.configure({
          provider: { awareness: session.awareness },
          user: { name: userName, color: colorFor(userName) },
        }),
        CommentMark,
        // Tables (D152–D153).
        ...TABLE_EXTENSIONS,
      ],
      editorProps: {
        attributes: {
          class:
            "sk-document min-h-[60vh] rounded-md border bg-background px-6 py-4 focus-visible:outline-hidden focus-visible:ring-2",
        },
      },
    },
    [session],
  );

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable);
  }, [editor, editable]);

  // A new thread: the selected fragment is marked at once with a fresh id, so
  // the mark moves with the text while the comment is being written.
  const startDraft = () => {
    if (!editor || draft) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) {
      toastError(t("comments.selectFirst"));
      return;
    }
    const id = crypto.randomUUID();
    const quote = editor.state.doc.textBetween(from, to, " ").slice(0, 300);
    editor.chain().focus().setMark("comment", { id }).run();
    setDraft({ id, quote });
    setActiveId(id);
  };
  const cancelDraft = () => {
    if (editor && draft) removeCommentMark(editor, draft.id);
    setDraft(null);
  };
  const submitDraft = async (body: string) => {
    if (!draft) return false;
    const result = await startCommentThread(documentId, draft.id, body, draft.quote);
    if (!result.success) {
      toastError(result.message);
      return false;
    }
    setDraft(null);
    await load();
    return true;
  };

  // The open threads' fragments are highlighted; the active one more.
  const open = (threads ?? []).filter((th) => !th.resolved).map((th) => th.id);
  if (draft) open.push(draft.id);
  const css = open
    .map((id) => {
      const strong = id === activeId;
      return `.sk-document span[data-comment-id="${id}"]{background:${strong ? "rgb(250 204 21 / .55)" : "rgb(250 204 21 / .3)"};border-bottom:2px solid rgb(234 179 8);cursor:pointer}`;
    })
    .join("\n");

  const selectThread = (id: string) => {
    setActiveId(id);
    editorBox.current?.querySelector(`span[data-comment-id="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-2">
        {editor && (
          <Toolbar editor={editor} disabled={!editable}>
            <Toggle
              size="sm"
              disabled={!editable || Boolean(draft)}
              pressed={false}
              onPressedChange={startDraft}
              aria-label={t("editor.toolbar.comment")}
              title={t("editor.toolbar.comment")}
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden />
            </Toggle>
            {/* Last: inside a table its actions take a row of their own. */}
            <TableTools editor={editor} disabled={!editable} />
          </Toolbar>
        )}
        <style>{css}</style>
        <div
          ref={editorBox}
          onClick={(e) => {
            const id = (e.target as HTMLElement).closest("[data-comment-id]")?.getAttribute("data-comment-id");
            if (id && open.includes(id)) {
              setActiveId(id);
              document.querySelector(`[data-thread-id="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
            }
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
      <CommentsPanel
        documentId={documentId}
        canResolve={canResolve}
        threads={threads}
        activeId={activeId}
        onSelect={selectThread}
        onChanged={() => void load()}
        draft={draft}
        onSubmitDraft={submitDraft}
        onCancelDraft={cancelDraft}
      />
    </div>
  );
}

type ToolKey =
  | "bold"
  | "italic"
  | "strike"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "orderedList"
  | "blockquote"
  | "codeBlock"
  | "horizontalRule"
  | "undo"
  | "redo";

type Tool = {
  key: ToolKey;
  icon: LucideIcon;
  active?: (e: Editor) => boolean;
  run: (e: Editor) => void;
};

const TOOLS: Tool[] = [
  { key: "bold", icon: Bold, active: (e) => e.isActive("bold"), run: (e) => e.chain().focus().toggleBold().run() },
  { key: "italic", icon: Italic, active: (e) => e.isActive("italic"), run: (e) => e.chain().focus().toggleItalic().run() },
  { key: "strike", icon: Strikethrough, active: (e) => e.isActive("strike"), run: (e) => e.chain().focus().toggleStrike().run() },
  { key: "heading1", icon: Heading1, active: (e) => e.isActive("heading", { level: 1 }), run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { key: "heading2", icon: Heading2, active: (e) => e.isActive("heading", { level: 2 }), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { key: "heading3", icon: Heading3, active: (e) => e.isActive("heading", { level: 3 }), run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { key: "bulletList", icon: List, active: (e) => e.isActive("bulletList"), run: (e) => e.chain().focus().toggleBulletList().run() },
  { key: "orderedList", icon: ListOrdered, active: (e) => e.isActive("orderedList"), run: (e) => e.chain().focus().toggleOrderedList().run() },
  { key: "blockquote", icon: Quote, active: (e) => e.isActive("blockquote"), run: (e) => e.chain().focus().toggleBlockquote().run() },
  { key: "codeBlock", icon: Code, active: (e) => e.isActive("codeBlock"), run: (e) => e.chain().focus().toggleCodeBlock().run() },
  { key: "horizontalRule", icon: Minus, run: (e) => e.chain().focus().setHorizontalRule().run() },
  { key: "undo", icon: Undo2, run: (e) => e.chain().focus().undo().run() },
  { key: "redo", icon: Redo2, run: (e) => e.chain().focus().redo().run() },
];

function Toolbar({ editor, disabled, children }: { editor: Editor; disabled: boolean; children?: React.ReactNode }) {
  const t = useTranslations("documents");
  // Re-render on every change of the selection or the text, so «pressed» follows.
  const [, setTick] = useState(0);
  useEffect(() => {
    const rerender = () => setTick((n) => n + 1);
    editor.on("transaction", rerender);
    return () => {
      editor.off("transaction", rerender);
    };
  }, [editor]);
  return (
    <div role="toolbar" aria-label={t("editor.toolbar.label")} className="flex flex-wrap gap-1 rounded-md border p-1">
      {TOOLS.map(({ key, icon: Icon, active, run }) => (
        <Toggle
          key={key}
          size="sm"
          disabled={disabled}
          pressed={active ? active(editor) : false}
          onPressedChange={() => run(editor)}
          aria-label={t(`editor.toolbar.${key}`)}
          title={t(`editor.toolbar.${key}`)}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </Toggle>
      ))}
      {children}
    </div>
  );
}
