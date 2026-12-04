// Requirement — owner 2026-12-04, D154–D158 (and D122), in Ukrainian:
//   · D154: «Новий документ» asks what it is — «Текст» (as before, the default) or
//     «Схема BPMN» — and starts that kind, for the mentor's student or for oneself;
//     in the list a schema is said to be one;
//   · the page of a schema opens the schema editor, a text — the text editor;
//   · D122/D158, the pencil bar: nobody edits — «Правити»; I edit — «Завершити
//     правку», and when someone asks — «<імʼя> просить правку» with «Віддати»;
//     someone else edits — «Зараз править <імʼя>» with «Попросити правку», and
//     once asked — that it was asked, no second request; while the connection is
//     not there — nothing to press;
//   · D122, the browser side: who holds the pencil comes with the stream (at once
//     and on each change); an edit the server refused because the pencil is not
//     this tab's (409) does not close the schema — the tab starts again from the
//     server's copy, and the refused edit is not sent again.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { setTestLocale } from "../helpers/i18n";

const actions = vi.hoisted(() => ({ create: vi.fn(), createOwn: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
const reads = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/actions/document.actions", () => ({
  createDocument: actions.create,
  createOwnDocument: actions.createOwn,
  renameDocument: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => router,
}));
vi.mock("@/skillklan/documents/session", () => ({ openDocument: reads.open }));
vi.mock("@/skillklan/documents/access", () => ({ myStudents: vi.fn(async () => []), canDeleteDocument: vi.fn(async () => false) }));
vi.mock("@/components/documents/DocumentEditor", () => ({ default: () => <div data-testid="text-editor" /> }));
vi.mock("@/components/documents/BpmnEditor", () => ({ default: () => <div data-testid="bpmn-editor" /> }));

import DocumentsOverview from "@/components/documents/DocumentsOverview";
import DocumentPage from "@/app/dashboard/documents/[id]/page";
import PencilBar from "@/components/documents/PencilBar";
import { DocumentSync, type SyncDeps } from "@/components/documents/documentSync";
import type { PencilView } from "@/skillklan/documents/hub";

const when = new Date("2026-12-04T10:00:00Z");
const pencil = (over: Partial<PencilView> = {}): PencilView => ({ holder: null, mine: false, request: null, requestMine: false, ...over });

beforeEach(() => {
  setTestLocale("uk");
  actions.create.mockReset().mockResolvedValue({ success: true, data: { id: "new" } });
  actions.createOwn.mockReset().mockResolvedValue({ success: true, data: { id: "new" } });
  router.push.mockReset();
  reads.open.mockReset();
});

describe("D154 — «Новий документ»: a text or a BPMN schema", () => {
  const overview = {
    own: [
      { id: "t", title: "Вимоги", kind: "text" as const, updatedAt: when },
      { id: "s", title: "Процес замовлення", kind: "bpmn" as const, updatedAt: when },
    ],
    students: [{ userId: 1001, name: "Анна", documents: [] }],
  };

  it("a text is the default; «Схема BPMN» starts a schema — for oneself and for a student", async () => {
    const u = userEvent.setup();
    render(<DocumentsOverview overview={overview} />);
    const own = screen.getByRole("region", { name: "Мої документи" });
    await u.click(within(own).getByRole("button", { name: "Новий документ" }));
    expect(screen.getByRole("radio", { name: "Текст" })).toBeChecked();
    await u.type(screen.getByLabelText("Назва"), "Нотатки");
    await u.click(screen.getByRole("button", { name: "Створити" }));
    expect(actions.createOwn).toHaveBeenLastCalledWith("Нотатки", "text");

    await u.click(within(own).getByRole("button", { name: "Новий документ" }));
    await u.click(screen.getByRole("radio", { name: "Схема BPMN" }));
    await u.type(screen.getByLabelText("Назва"), "Мій процес");
    await u.click(screen.getByRole("button", { name: "Створити" }));
    expect(actions.createOwn).toHaveBeenLastCalledWith("Мій процес", "bpmn");

    await u.click(within(screen.getByText("Анна").parentElement!).getByRole("button", { name: "Новий документ" }));
    await u.click(screen.getByRole("radio", { name: "Схема BPMN" }));
    await u.type(screen.getByLabelText("Назва"), "Процес для Анни");
    await u.click(screen.getByRole("button", { name: "Створити" }));
    expect(actions.create).toHaveBeenLastCalledWith(1001, "Процес для Анни", "bpmn");
  });

  it("in the list a schema says it is one; a text does not", () => {
    render(<DocumentsOverview overview={overview} />);
    expect(screen.getByRole("link", { name: /Процес замовлення/ })).toHaveTextContent("Схема BPMN");
    expect(screen.getByRole("link", { name: /Вимоги/ })).not.toHaveTextContent("Схема BPMN");
  });
});

describe("the page opens the editor of its kind", () => {
  const opened = (kind: "text" | "bpmn") => ({
    ok: true,
    role: "student",
    title: "Х",
    kind,
    studentCabinetId: 1001,
    viewer: { name: "Анна", cabinetId: 1001, userId: "u" },
  });

  it("a schema — the schema editor; a text — the text editor", async () => {
    reads.open.mockResolvedValue(opened("bpmn"));
    const { unmount } = render(await DocumentPage({ params: Promise.resolve({ id: "s" }) }));
    expect(screen.getByTestId("bpmn-editor")).toBeInTheDocument();
    expect(screen.queryByTestId("text-editor")).not.toBeInTheDocument();
    unmount();
    reads.open.mockResolvedValue(opened("text"));
    render(await DocumentPage({ params: Promise.resolve({ id: "t" }) }));
    expect(screen.getByTestId("text-editor")).toBeInTheDocument();
  });
});

describe("D122, D158 — the pencil bar", () => {
  const bar = (view: PencilView, disabled = false) => {
    const onAction = vi.fn();
    render(<PencilBar pencil={view} disabled={disabled} onAction={onAction} />);
    return onAction;
  };

  it("nobody edits — «Правити» takes it", async () => {
    const onAction = bar(pencil());
    expect(screen.getByText("Схему зараз ніхто не править.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Правити" }));
    expect(onAction).toHaveBeenCalledWith("take");
  });

  it("I edit — «Завершити правку»; someone asks — their name and «Віддати»", async () => {
    const onAction = bar(pencil({ holder: "Анна", mine: true, request: "Олена" }));
    expect(screen.getByText("Ви правите схему.")).toBeInTheDocument();
    expect(screen.getByText("Олена просить правку.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Віддати" }));
    expect(onAction).toHaveBeenCalledWith("give");
    await userEvent.click(screen.getByRole("button", { name: "Завершити правку" }));
    expect(onAction).toHaveBeenCalledWith("release");
  });

  it("someone else edits — who, and «Попросити правку»; no «Правити»", async () => {
    const onAction = bar(pencil({ holder: "Анна" }));
    expect(screen.getByText("Зараз править Анна.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Правити" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Попросити правку" }));
    expect(onAction).toHaveBeenCalledWith("request");
  });

  it("once asked — said so, and no second request (paired: not asked — the button, above)", () => {
    bar(pencil({ holder: "Анна", request: "Олена", requestMine: true }));
    expect(screen.getByText("Запит надіслано — Анна вирішить.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Попросити правку" })).not.toBeInTheDocument();
  });

  it("without a connection nothing can be pressed", () => {
    bar(pencil(), true);
    expect(screen.getByRole("button", { name: "Правити" })).toBeDisabled();
  });
});

describe("D122 — the browser side of the pencil", () => {
  type Handler = (ev: MessageEvent) => void;
  function fakeServer(status: number) {
    const handlers = new Map<string, Handler>();
    const posts: unknown[] = [];
    const deps: SyncDeps = {
      openStream: () => ({
        readyState: 1,
        onerror: null,
        addEventListener: (type: string, h: Handler) => void handlers.set(type, h),
        close: () => {},
      }),
      // As the real route: 409 is for an edit only; a cursor alone is taken (204).
      fetch: async (_url, init) => {
        const body = JSON.parse(String(init.body));
        posts.push(body);
        return { status: body.update ? status : 204 };
      },
    };
    const emit = (type: string, data: unknown) => handlers.get(type)!({ data: JSON.stringify(data) } as MessageEvent);
    return { deps, emit, posts };
  }
  const emptySync = (extra: object = {}) => {
    const doc = new Y.Doc();
    const state = Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
    return { state, awareness: "AA==", ...extra };
  };

  it("who holds the pencil arrives with the stream: at once, and on each change", () => {
    const server = fakeServer(204);
    const doc = new Y.Doc();
    const sync = new DocumentSync("s", doc, new Awareness(doc), () => {}, server.deps);
    const seen: PencilView[] = [];
    sync.onPencil = (p) => seen.push(p);
    sync.start();
    server.emit("sync", emptySync({ pencil: pencil({ holder: "Анна" }) }));
    server.emit("pencil", pencil());
    expect(seen).toEqual([pencil({ holder: "Анна" }), pencil()]);
    sync.stop();
  });

  it("a viewer sends nothing on opening: what the server already has — deletions too — is not sent back", async () => {
    vi.useFakeTimers();
    // the server's schema was edited twice: the first XML was replaced (a deletion)
    const server0 = new Y.Doc();
    server0.getMap("schema").set("xml", "<one/>");
    server0.getMap("schema").set("xml", "<two/>");
    const state = Buffer.from(Y.encodeStateAsUpdate(server0)).toString("base64");
    const server = fakeServer(409);
    const doc = new Y.Doc();
    const sync = new DocumentSync("s", doc, new Awareness(doc), () => {}, server.deps);
    const rejected = vi.fn();
    sync.onRejected = rejected;
    sync.start();
    server.emit("sync", { state, awareness: "AA==" });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(doc.getMap("schema").get("xml")).toBe("<two/>");
    expect(server.posts.filter((p) => (p as { update?: string }).update)).toEqual([]);
    expect(rejected).not.toHaveBeenCalled();
    sync.stop();
    vi.useRealTimers();
  });

  it("an edit refused for lack of the pencil (409): not closed, starts again, not sent again", async () => {
    vi.useFakeTimers();
    const server = fakeServer(409);
    const doc = new Y.Doc();
    const states: string[] = [];
    const sync = new DocumentSync("s", doc, new Awareness(doc), (s) => states.push(s.status), server.deps);
    const rejected = vi.fn();
    sync.onRejected = rejected;
    sync.start();
    server.emit("sync", emptySync());
    doc.getText("bpmn").insert(0, "<mine/>");
    await vi.advanceTimersByTimeAsync(200);
    expect(server.posts).toHaveLength(1);
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(states).not.toContain("closed");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(server.posts).toHaveLength(1);
    sync.stop();
    vi.useRealTimers();
  });
});
