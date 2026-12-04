// @vitest-environment node
// Requirement — owner 2026-12-02 (D119, D122, «Усе в Job»): a mentor and a
// student write one document together and see each other's edits live:
//   · what one types, the other gets — and nobody gets their own edit back;
//   · nothing is lost while the connection is down: the edits wait and are sent
//     when it is back, and both people's edits end up in the document;
//   · the server restarting before it saved loses nothing either: the next
//     stream starts with the server's document and the tab sends what it lacks;
//   · the document is saved a moment after a change, and a fresh server
//     starts from what was saved;
//   · who is in the document is shown by the name the server knows — a browser
//     cannot rename itself or speak for another tab — and a closed tab leaves;
//   · a refused stream (access gone) stops the tab: nothing more is sent;
//   · a malformed or oversized edit is refused and changes nothing.
// The real hub (src/skillklan/documents/hub.ts) and the real browser side
// (DocumentSync); between them a fake of the two HTTP requests, in process.
import * as Y from "yjs";
import { Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import {
  DocumentTooLargeError,
  InvalidUpdateError,
  SAVE_DEBOUNCE_MS,
  createDocumentHub,
  type DocumentHub,
  type HubEvent,
  type Subscriber,
} from "@/skillklan/documents/hub";
import { MAX_DOCUMENT_BYTES, fromBase64, parseClientId, toBase64 } from "@/skillklan/documents/protocol";
import { DocumentSync, type SyncDeps, type SyncState } from "@/components/documents/documentSync";

const DOC = "doc-1";

// A database of one table: document id → saved state.
function memoryStore() {
  const saved = new Map<string, Uint8Array>();
  return {
    saved,
    load: async (id: string) => saved.get(id) ?? null,
    save: async (id: string, state: Uint8Array) => {
      saved.set(id, state);
    },
  };
}

// The server as a browser reaches it; `hub` can be swapped to restart it.
type Server = { hub: DocumentHub };

class FakeStream {
  readyState = 0;
  onerror: ((ev: Event) => unknown) | null = null;
  received = { update: 0, awareness: 0, comments: 0 };
  private handlers = new Map<string, ((ev: MessageEvent) => void)[]>();
  private listener = (event: HubEvent) => {
    // a text document has no pencil (D122 is about schemas)
    if (event.type === "pencil" || event.type === "gone") return;
    this.received[event.type]++;
    this.emit(event.type, event.type === "comments" ? "1" : toBase64(event.data));
  };
  private subscribedTo: DocumentHub | null = null;

  constructor(
    private server: Server,
    private who: Subscriber,
  ) {
    queueMicrotask(() => void this.connect());
  }

  addEventListener(type: string, handler: (ev: MessageEvent) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  private emit(type: string, data: string) {
    for (const handler of this.handlers.get(type) ?? []) handler({ data } as MessageEvent);
  }

  async connect() {
    if (this.readyState === 2) return;
    const hub = this.server.hub;
    const first = await hub.subscribe(DOC, this.who, this.listener);
    this.subscribedTo = hub;
    this.readyState = 1;
    this.emit("sync", JSON.stringify({ state: toBase64(first.state), awareness: toBase64(first.awareness) }));
  }

  private async drop() {
    await this.subscribedTo?.unsubscribe(DOC, this.who, this.listener);
    this.subscribedTo = null;
  }

  // The server ended the stream (its lifetime, a restart); the browser opens it again.
  async reconnect() {
    await this.drop();
    this.readyState = 0;
    this.onerror?.(new Event("error"));
    await this.connect();
  }

  // The server answered the reopening with an error: the browser gives up.
  async refuse() {
    await this.drop();
    this.readyState = 2;
    this.onerror?.(new Event("error"));
  }

  close() {
    this.readyState = 2;
    void this.drop();
  }
}

type Tab = {
  doc: Y.Doc;
  awareness: Awareness;
  sync: DocumentSync;
  stream: () => FakeStream;
  net: { online: boolean; posts: number };
  states: SyncState[];
  text: () => string;
};

// One browser tab of a person the server knows as `name`.
function openTab(server: Server, name: string): Tab {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  const net = { online: true, posts: 0 };
  let stream: FakeStream | null = null;
  const deps: SyncDeps = {
    openStream: (url) => {
      const clientId = parseClientId(new URL(url, "http://x").searchParams.get("client"))!;
      stream = new FakeStream(server, { key: `${name}:${clientId}`, clientId, name });
      return stream;
    },
    fetch: async (_url, init) => {
      net.posts++;
      if (!net.online) throw new TypeError("Failed to fetch");
      const body = JSON.parse(String(init.body));
      const who: Subscriber = { key: `${name}:${body.client}`, clientId: body.client, name };
      try {
        if (body.update) await server.hub.applyUpdate(DOC, who, fromBase64(body.update)!);
        if (body.awareness) await server.hub.applyAwareness(DOC, who, fromBase64(body.awareness)!);
        return { status: 204 };
      } catch {
        return { status: 400 };
      }
    },
  };
  const states: SyncState[] = [];
  const sync = new DocumentSync(DOC, doc, awareness, (s) => states.push(s), deps);
  sync.start();
  return { doc, awareness, sync, stream: () => stream!, net, states, text: () => doc.getText("t").toString() };
}

const waitSynced = (tab: Tab) => vi.waitFor(() => expect(tab.states.at(-1)?.synced).toBe(true));
const lastStatus = (tab: Tab) => tab.states.at(-1)?.status;

let store: ReturnType<typeof memoryStore>;
let server: Server;
const tabs: Tab[] = [];

beforeEach(() => {
  store = memoryStore();
  server = { hub: createDocumentHub(store) };
});

afterEach(async () => {
  for (const tab of tabs.splice(0)) {
    tab.sync.stop();
    tab.awareness.destroy();
  }
  await server.hub.reset();
});

const tab = (name: string) => {
  const t = openTab(server, name);
  tabs.push(t);
  return t;
};

describe("two people, one document", () => {
  it("what one types, the other gets; nobody gets their own edit back", async () => {
    const anna = tab("Анна");
    const mentor = tab("Ментор");
    await waitSynced(anna);
    await waitSynced(mentor);

    anna.doc.getText("t").insert(0, "Вимоги");
    await vi.waitFor(() => expect(mentor.text()).toBe("Вимоги"));
    mentor.doc.getText("t").insert(6, " до застосунку");
    await vi.waitFor(() => expect(anna.text()).toBe("Вимоги до застосунку"));

    // each stream got the other's edit once, never its own
    expect(anna.stream().received.update).toBe(1);
    expect(mentor.stream().received.update).toBe(1);
    await vi.waitFor(() => expect(lastStatus(anna)).toBe("saved"));
  });

  it("someone who opens it later starts with the whole text", async () => {
    const anna = tab("Анна");
    await waitSynced(anna);
    anna.doc.getText("t").insert(0, "Глосарій");
    await vi.waitFor(() => expect(lastStatus(anna)).toBe("saved"));
    const mentor = tab("Ментор");
    await vi.waitFor(() => expect(mentor.text()).toBe("Глосарій"));
  });
});

describe("nothing is lost", () => {
  it("offline: the edits wait, go out when the connection is back, and merge with the other's", async () => {
    const anna = tab("Анна");
    const mentor = tab("Ментор");
    await waitSynced(anna);
    await waitSynced(mentor);
    anna.doc.getText("t").insert(0, "AB");
    await vi.waitFor(() => expect(mentor.text()).toBe("AB"));

    anna.net.online = false;
    anna.doc.getText("t").insert(2, "-анна");
    mentor.doc.getText("t").insert(0, "ментор-");
    await vi.waitFor(() => expect(lastStatus(anna)).toBe("offline"));
    await vi.waitFor(() => expect(anna.text()).toBe("ментор-AB-анна")); // the stream still brings the mentor's
    expect(mentor.text()).toBe("ментор-AB");

    anna.net.online = true; // the retry comes within about a second
    await vi.waitFor(() => expect(mentor.text()).toBe("ментор-AB-анна"), { timeout: 5000 });
    await vi.waitFor(() => expect(lastStatus(anna)).toBe("saved"), { timeout: 5000 });
  });

  it("the server restarted before saving: the reconnecting tab sends back what it lacks", async () => {
    const anna = tab("Анна");
    const mentor = tab("Ментор");
    await waitSynced(anna);
    await waitSynced(mentor);
    anna.doc.getText("t").insert(0, "Незбережене");
    await vi.waitFor(() => expect(mentor.text()).toBe("Незбережене"));
    expect(store.saved.has(DOC)).toBe(false); // not saved yet — the debounce has not passed

    // restart: a new process, an empty memory, nothing in the database
    const old = server.hub;
    server.hub = createDocumentHub(store);
    await old.reset();
    await anna.stream().reconnect();
    await mentor.stream().reconnect();

    await server.hub.flush();
    await vi.waitFor(async () => {
      await server.hub.flush();
      const restored = new Y.Doc();
      Y.applyUpdate(restored, store.saved.get(DOC) ?? new Uint8Array([0, 0]));
      expect(restored.getText("t").toString()).toBe("Незбережене");
    });
    expect(mentor.text()).toBe("Незбережене");
  });

  it("saved a moment after a change; a fresh server starts from what was saved", async () => {
    const anna = tab("Анна");
    await waitSynced(anna);
    anna.doc.getText("t").insert(0, "Збережене");
    await vi.waitFor(() => expect(store.saved.has(DOC)).toBe(true), { timeout: SAVE_DEBOUNCE_MS + 2000 });

    const fresh = createDocumentHub(store);
    const first = await fresh.subscribe(DOC, { key: "x:1", clientId: 1, name: "x" }, () => {});
    const doc = new Y.Doc();
    Y.applyUpdate(doc, first.state);
    expect(doc.getText("t").toString()).toBe("Збережене");
    await fresh.reset();
  });
});

describe("who is in the document", () => {
  it("by the name the server knows, whatever the browser claims; a closed tab leaves", async () => {
    const anna = tab("Анна");
    const mentor = tab("Ментор");
    await waitSynced(anna);
    await waitSynced(mentor);
    anna.awareness.setLocalStateField("user", { name: "Адміністратор", color: "#123456" });

    const namesSeenBy = (t: Tab) =>
      [...t.awareness.getStates().entries()]
        .filter(([id]) => id !== t.doc.clientID)
        .map(([, s]) => (s as { user?: { name?: string } }).user?.name);
    await vi.waitFor(() => expect(namesSeenBy(mentor)).toEqual(["Анна"]));
    const annaState = mentor.awareness.getStates().get(anna.doc.clientID) as { user: { color: string } };
    expect(annaState.user.color).toBe("#123456");

    anna.sync.stop();
    await vi.waitFor(() => expect(namesSeenBy(mentor)).toEqual([]));
  });

  it("a browser cannot speak for another tab's client id, nor send a malformed cursor", async () => {
    const other = new Awareness(new Y.Doc());
    other.setLocalStateField("user", { name: "Чужий" });
    const who: Subscriber = { key: "Анна:1", clientId: 1, name: "Анна" };
    await expect(server.hub.applyAwareness(DOC, who, encodeAwarenessUpdate(other, [other.clientID]))).rejects.toBeInstanceOf(
      InvalidUpdateError,
    );
    await expect(server.hub.applyAwareness(DOC, who, new Uint8Array([200, 1, 2]))).rejects.toBeInstanceOf(InvalidUpdateError);
    other.destroy();
  });
});

describe("refusals", () => {
  it("a refused stream stops the tab: «closed», and nothing more is sent", async () => {
    const anna = tab("Анна");
    await waitSynced(anna);
    await anna.stream().refuse();
    expect(lastStatus(anna)).toBe("closed");
    const posts = anna.net.posts;
    anna.doc.getText("t").insert(0, "Після закриття");
    await new Promise((r) => setTimeout(r, 200));
    expect(anna.net.posts).toBe(posts);
  });

  it("a malformed edit is refused and changes nothing", async () => {
    const who: Subscriber = { key: "Анна:1", clientId: 1, name: "Анна" };
    await expect(server.hub.applyUpdate(DOC, who, new Uint8Array([1, 2, 3, 4, 5, 255, 255]))).rejects.toBeInstanceOf(
      InvalidUpdateError,
    );
    const first = await server.hub.subscribe(DOC, who, () => {});
    const doc = new Y.Doc();
    Y.applyUpdate(doc, first.state);
    expect(doc.getText("t").toString()).toBe("");
  });

  it("a document that would grow past MAX_DOCUMENT_BYTES takes no more edits", async () => {
    const who: Subscriber = { key: "Анна:1", clientId: 1, name: "Анна" };
    const big = new Y.Doc();
    big.getText("t").insert(0, "x".repeat(MAX_DOCUMENT_BYTES + 1024));
    await expect(server.hub.applyUpdate(DOC, who, Y.encodeStateAsUpdate(big))).rejects.toBeInstanceOf(DocumentTooLargeError);
    const small = new Y.Doc();
    small.getText("t").insert(0, "норма");
    await expect(server.hub.applyUpdate(DOC, who, Y.encodeStateAsUpdate(small))).resolves.toBeUndefined();
  });
});
