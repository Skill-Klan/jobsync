"use client";
import "bpmn-js/dist/assets/diagram-js.css";
import "bpmn-js/dist/assets/bpmn-js.css";
import "bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { ArrowLeft, Download, FileUp, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale, useTranslations } from "@/i18n/client";
import { toastError } from "@/lib/toast";
import { BPMN_FILE_MAX_BYTES, BPMN_MAP, BPMN_XML, type PencilAction } from "@/skillklan/documents/protocol";
import type { PencilView } from "@/skillklan/documents/hub";
import { DocumentSync, type SyncState } from "./documentSync";
import { Presence, SyncLine, TitleLine } from "./DocumentEditor";
import PencilBar from "./PencilBar";
import DeleteDocumentButton from "./DeleteDocumentButton";
import { translateModule } from "./bpmnTranslate";
import SchemaComments, { openCountsByElement, type PickedElement } from "./SchemaComments";
import { listDocumentComments } from "@/actions/document-comment.actions";
import type { ThreadView } from "@/skillklan/documents/comments";

// A BPMN schema (owner 2026-12-04, D154–D158): the same live document as a text —
// the Y.Doc kept in step by DocumentSync — holding the diagram's BPMN XML. One
// person edits at a time (D122): whoever holds the pencil gets the modeler with
// its palette; everyone else sees a viewer that follows each change. The pencil
// is the server's: «Правити», «Завершити правку», «Попросити правку», «Віддати»
// go to /api/documents/:id/pencil; the stream says who holds it. Both may download
// the diagram (BPMN XML for Camunda Modeler, PNG); the holder may open a .bpmn file.
// The bpmn.io logo stays visible: its licence asks for it.
// Comments on elements (D163–D166): a click picks an element, «Коментар до
// елемента» starts a thread on it; each element shows how many open threads it has;
// the panel is on the right and can be hidden (SchemaComments).

type Props = {
  id: string;
  title: string;
  userName: string;
  studentName: string | null;
  role: "student" | "mentor";
  canDelete?: boolean;
};

type Session = { doc: Y.Doc; awareness: Awareness; sync: DocumentSync };

const NOBODY: PencilView = { holder: null, mine: false, request: null, requestMine: false };

// bpmn-js instances, typed by what is used here.
type Shape = { id: string; type: string; labelTarget?: Shape; businessObject?: { name?: string } };
type DiagramCanvas = {
  viewbox(box?: unknown): unknown;
  zoom(level: string, center?: "auto"): void;
  addMarker(id: string, marker: string): void;
  removeMarker(id: string, marker: string): void;
  scrollToElement(element: Shape, padding?: number): void;
  getRootElement(): Shape;
};
type Overlays = {
  add(id: string, type: string, overlay: { position: { top?: number; right?: number }; html: HTMLElement }): void;
  remove(filter: { type: string }): void;
};
type Registry = { get(id: string): Shape | undefined; getAll(): Shape[] };
type Diagram = {
  importXML(xml: string): Promise<unknown>;
  saveXML(options?: { format?: boolean }): Promise<{ xml?: string }>;
  saveSVG(): Promise<{ svg: string }>;
  get(name: "canvas"): DiagramCanvas;
  get(name: "overlays"): Overlays;
  get(name: "elementRegistry"): Registry;
  on(event: string, callback: (event: { element?: Shape }) => void): void;
  destroy(): void;
  createDiagram?: () => Promise<unknown>;
};

const BADGE = "sk-comments";

export default function BpmnEditor({ id, title, studentName, role, canDelete = false }: Props) {
  const t = useTranslations("documents");
  const [session, setSession] = useState<Session | null>(null);
  const [sync, setSync] = useState<SyncState>({ status: "connecting", synced: false });
  const [pencil, setPencil] = useState<PencilView>(NOBODY);
  // A refused edit (409) means this tab's copy differs from the server's: start again.
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const connection = new DocumentSync(id, doc, awareness, setSync);
    connection.onPencil = setPencil;
    connection.onRejected = () => setGeneration((g) => g + 1);
    connection.start();
    setSession({ doc, awareness, sync: connection });
    return () => {
      connection.stop();
      awareness.destroy();
      doc.destroy();
      setSession(null);
    };
  }, [id, generation]);

  const act = useCallback(
    async (action: PencilAction) => {
      if (!session) return;
      try {
        const response = await fetch(`/api/documents/${encodeURIComponent(id)}/pencil`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ client: session.doc.clientID, action }),
          credentials: "same-origin",
        });
        if (response.status === 200 || response.status === 409) setPencil(await response.json());
        else toastError(t("errors.saveFailed"));
      } catch {
        toastError(t("errors.saveFailed"));
      }
    },
    [id, session, t],
  );

  const online = sync.synced && sync.status !== "closed" && sync.status !== "offline";

  // Comments on elements (D163–D166): loaded now, and again whenever the stream
  // says they changed.
  const [threads, setThreads] = useState<ThreadView[] | null>([]);
  const [picked, setPicked] = useState<PickedElement | null>(null);
  const [present, setPresent] = useState<Set<string> | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await listDocumentComments(id).catch(() => null);
    setThreads(result?.success ? result.data : null);
  }, [id]);
  useEffect(() => {
    if (!session) return;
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
  const focusElement = (threads ?? []).find((th) => th.id === activeId)?.elementId ?? null;

  return (
    <div className="space-y-4">
      <Link href="/dashboard/documents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {t("editor.back")}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TitleLine id={id} title={title} />
        {canDelete && <DeleteDocumentButton id={id} />}
      </div>
      {studentName && <p className="text-sm text-muted-foreground">{t("editor.of", { name: studentName })}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {session ? <Presence awareness={session.awareness} /> : <span />}
        <SyncLine state={sync} />
      </div>
      <PencilBar pencil={pencil} disabled={!online} onAction={(a) => void act(a)} />
      <p className="text-sm text-muted-foreground md:hidden">{t("bpmn.phone")}</p>
      {session ? (
        <SchemaComments
          documentId={id}
          canResolve={role === "mentor"}
          threads={threads}
          selected={picked}
          presentIds={present}
          activeId={activeId}
          onSelectThread={setActiveId}
          onChanged={() => void load()}
        >
          <Canvas
            key={`${generation}`}
            session={session}
            title={title}
            editable={pencil.mine && online}
            threads={threads ?? []}
            picked={picked?.id ?? null}
            focus={focusElement}
            onPick={setPicked}
            onElements={setPresent}
            onBadge={(elementId) => {
              const first = (threads ?? []).find((th) => th.elementId === elementId && !th.resolved);
              if (first) setActiveId(first.id);
            }}
          />
        </SchemaComments>
      ) : (
        <p className="text-muted-foreground">{t("bpmn.loading")}</p>
      )}
    </div>
  );
}

function Canvas({
  session,
  title,
  editable,
  threads,
  picked,
  focus,
  onPick,
  onElements,
  onBadge,
}: {
  session: Session;
  title: string;
  editable: boolean;
  threads: ThreadView[];
  picked: string | null;
  focus: string | null;
  onPick: (element: PickedElement | null) => void;
  onElements: (ids: Set<string>) => void;
  onBadge: (elementId: string) => void;
}) {
  const t = useTranslations("documents");
  // Bumped each time the diagram is drawn again: the badges go back on.
  const [drawn, setDrawn] = useState(0);
  const callbacks = useRef({ onPick, onElements, onBadge });
  callbacks.current = { onPick, onElements, onBadge };
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const diagram = useRef<Diagram | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const [empty, setEmpty] = useState(false);
  const map = session.doc.getMap<string>(BPMN_MAP);

  // The holder's diagram, as XML, into the shared document — only when it changed.
  const writeBack = useCallback(async () => {
    const instance = diagram.current;
    if (!instance) return;
    const { xml } = await instance.saveXML({ format: true });
    if (xml && xml !== map.get(BPMN_XML)) session.doc.transact(() => map.set(BPMN_XML, xml));
  }, [map, session]);

  // A modeler for the holder, a viewer for everyone else; made again when that changes.
  useEffect(() => {
    let gone = false;
    let following = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reportElements = (instance: Diagram) => {
      const root = instance.get("canvas").getRootElement();
      const ids = instance
        .get("elementRegistry")
        .getAll()
        .filter((el) => el !== root && el.type !== "label")
        .map((el) => el.id);
      callbacks.current.onElements(new Set(ids));
      setDrawn((n) => n + 1);
    };
    const show = async (instance: Diagram, xml: string, keepView: boolean) => {
      const canvas = instance.get("canvas");
      const view = keepView ? canvas.viewbox() : null;
      try {
        await instance.importXML(xml);
        if (gone) return;
        setFailed(false);
        setEmpty(false);
        if (view) canvas.viewbox(view);
        else canvas.zoom("fit-viewport", "auto");
        reportElements(instance);
      } catch {
        if (!gone) setFailed(true);
      }
    };
    const follow = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const xml = map.get(BPMN_XML);
        if (diagram.current && xml) void show(diagram.current, xml, true);
      }, 150);
    };

    void (async () => {
      const Ctor = editable
        ? (await import("bpmn-js/lib/Modeler")).default
        : (await import("bpmn-js/lib/NavigatedViewer")).default;
      if (gone || !box.current) return;
      const instance = new Ctor({
        container: box.current,
        additionalModules: [translateModule(locale)],
      }) as unknown as Diagram;
      diagram.current = instance;
      // A click picks an element for a comment (D163); the empty canvas — nothing.
      instance.on("element.click", ({ element }) => {
        const target = element?.labelTarget ?? element;
        const root = instance.get("canvas").getRootElement();
        if (!target || target === root) callbacks.current.onPick(null);
        else callbacks.current.onPick({ id: target.id, name: target.businessObject?.name?.trim() ?? "" });
      });
      const xml = map.get(BPMN_XML);
      if (xml) await show(instance, xml, false);
      else if (editable && instance.createDiagram) {
        await instance.createDiagram();
        if (gone) return;
        setEmpty(false);
        reportElements(instance);
        await writeBack();
      } else setEmpty(true);
      if (gone) return;
      if (editable) {
        let pending: ReturnType<typeof setTimeout> | null = null;
        instance.on("commandStack.changed", () => {
          reportElements(instance);
          if (pending) clearTimeout(pending);
          pending = setTimeout(() => void writeBack(), 300);
        });
      } else {
        map.observe(follow);
        following = true;
      }
    })();

    return () => {
      gone = true;
      if (timer) clearTimeout(timer);
      if (following) map.unobserve(follow);
      diagram.current?.destroy();
      diagram.current = null;
    };
  }, [editable, locale, map, writeBack]);

  // The badges: how many open threads each element has; a click opens its thread.
  useEffect(() => {
    const instance = diagram.current;
    if (!instance) return;
    const overlays = instance.get("overlays");
    const registry = instance.get("elementRegistry");
    overlays.remove({ type: BADGE });
    for (const [elementId, count] of openCountsByElement(threads)) {
      if (!registry.get(elementId)) continue;
      const badge = document.createElement("button");
      badge.type = "button";
      badge.className = "sk-comment-badge";
      badge.textContent = String(count);
      badge.setAttribute("aria-label", t("comments.title"));
      badge.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.current.onBadge(elementId);
      });
      overlays.add(elementId, BADGE, { position: { top: -10, right: 10 }, html: badge });
    }
  }, [threads, drawn, t]);

  // The picked element is marked on the schema.
  useEffect(() => {
    const instance = diagram.current;
    if (!instance || !picked) return;
    const canvas = instance.get("canvas");
    if (!instance.get("elementRegistry").get(picked)) return;
    canvas.addMarker(picked, "sk-picked");
    return () => {
      if (diagram.current === instance && instance.get("elementRegistry").get(picked)) canvas.removeMarker(picked, "sk-picked");
    };
  }, [picked, drawn]);

  // A thread picked in the panel brings its element into view.
  useEffect(() => {
    const instance = diagram.current;
    const element = focus ? instance?.get("elementRegistry").get(focus) : undefined;
    if (instance && element) instance.get("canvas").scrollToElement(element, 80);
  }, [focus]);

  const download = (name: string, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const safeName = title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "schema";

  const exportXml = async () => {
    const xml = (await diagram.current?.saveXML({ format: true }))?.xml;
    if (xml) download(`${safeName}.bpmn`, new Blob([xml], { type: "application/xml" }));
  };

  const exportPng = async () => {
    const svg = (await diagram.current?.saveSVG())?.svg;
    if (!svg) return;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const image = new Image();
    image.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, image.width * scale);
      canvas.height = Math.max(1, image.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => blob && download(`${safeName}.png`, blob), "image/png");
    };
    image.src = url;
  };

  const importFile = async (chosen: File | undefined) => {
    if (!chosen || !diagram.current) return;
    if (chosen.size > BPMN_FILE_MAX_BYTES) {
      toastError(t("bpmn.tooLarge", { max: Math.round(BPMN_FILE_MAX_BYTES / 1024) }));
      return;
    }
    try {
      await diagram.current.importXML(await chosen.text());
      diagram.current.get("canvas").zoom("fit-viewport", "auto");
      setFailed(false);
      setEmpty(false);
      await writeBack();
    } catch {
      toastError(t("bpmn.importFailed"));
      const xml = map.get(BPMN_XML);
      if (xml) await diagram.current.importXML(xml).catch(() => setFailed(true));
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => void exportXml()} disabled={empty || failed}>
          <Download className="mr-1 h-4 w-4" aria-hidden />
          {t("bpmn.exportXml")}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => void exportPng()} disabled={empty || failed}>
          <ImageIcon className="mr-1 h-4 w-4" aria-hidden />
          {t("bpmn.exportPng")}
        </Button>
        {editable && (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => file.current?.click()}>
              <FileUp className="mr-1 h-4 w-4" aria-hidden />
              {t("bpmn.importFile")}
            </Button>
            <input
              ref={file}
              type="file"
              accept=".bpmn,.xml,application/xml,text/xml"
              className="hidden"
              onChange={(e) => {
                void importFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("bpmn.renderFailed")}
        </p>
      )}
      {empty && !editable && <p className="text-sm text-muted-foreground">{t("bpmn.empty")}</p>}
      {/* The diagram is drawn on white whatever the theme: its own colours are dark. */}
      <div ref={box} className="sk-bpmn h-[70vh] min-h-[420px] w-full overflow-hidden rounded-md border bg-white text-black" />
    </div>
  );
}
