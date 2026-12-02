"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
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
import { useTranslations } from "@/i18n/client";
import { toastError } from "@/lib/toast";
import { TITLE_MAX } from "@/skillklan/documents/protocol";
import { DocumentSync, type SyncState } from "./documentSync";

// One shared document (D119–D126): the editor, who is in it, and how saving
// stands. The text lives in a Y.Doc that DocumentSync keeps in step with the
// server; TipTap edits it through the Collaboration extension, and the others'
// cursors come through CollaborationCursor.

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
};

type Session = { doc: Y.Doc; awareness: Awareness };

export default function DocumentEditor({ id, title, userName, studentName }: Props) {
  const t = useTranslations("documents");
  const [session, setSession] = useState<Session | null>(null);
  const [sync, setSync] = useState<SyncState>({ status: "connecting", synced: false });

  useEffect(() => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const connection = new DocumentSync(id, doc, awareness, setSync);
    connection.start();
    setSession({ doc, awareness });
    return () => {
      connection.stop();
      awareness.destroy();
      doc.destroy();
      setSession(null);
    };
  }, [id]);

  return (
    <div className="space-y-4">
      <Link
        href="/dashboard/documents"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {t("editor.back")}
      </Link>
      <TitleLine id={id} title={title} />
      {studentName && <p className="text-sm text-muted-foreground">{t("editor.of", { name: studentName })}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {session ? <Presence awareness={session.awareness} /> : <span />}
        <SyncLine state={sync} />
      </div>
      {session ? (
        <CollaborativeEditor key={id} session={session} userName={userName} editable={sync.synced && sync.status !== "closed"} />
      ) : (
        <p className="text-muted-foreground">{t("editor.loading")}</p>
      )}
    </div>
  );
}

function TitleLine({ id, title }: { id: string; title: string }) {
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

function Presence({ awareness }: { awareness: Awareness }) {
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

function SyncLine({ state }: { state: SyncState }) {
  const t = useTranslations("documents");
  const alert = state.status === "offline" || state.status === "closed";
  return (
    <p role={alert ? "alert" : "status"} className={alert ? "text-destructive" : "text-muted-foreground"}>
      {t(`editor.status.${state.status}`)}
    </p>
  );
}

function CollaborativeEditor({ session, userName, editable }: { session: Session; userName: string; editable: boolean }) {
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

  return (
    <div className="space-y-2">
      {editor && <Toolbar editor={editor} disabled={!editable} />}
      <EditorContent editor={editor} />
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

function Toolbar({ editor, disabled }: { editor: Editor; disabled: boolean }) {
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
    </div>
  );
}
