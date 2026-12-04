// @vitest-environment node
// Requirement — owner 2026-12-02/04 (D122, D154–D158): a BPMN schema is edited by
// one person at a time — «олівець»:
//   · D122: both the mentor and the student may edit, never at once: whoever takes
//     the pencil edits; the other cannot change the schema but sees every change;
//   · D156: the pencil comes free by itself after 5 minutes with no edit by its
//     holder (an edit starts the 5 minutes again); a closed tab or a lost connection
//     frees it in about a minute — a stream that reopens in time (it does so every
//     few minutes on purpose) keeps it;
//   · D158: «Попросити правку» tells the holder who asks; the holder decides —
//     «Віддати» hands the pencil to the one who asked; nobody can take it from the
//     holder meanwhile;
//   · everyone who has the schema open learns at once who holds the pencil and who
//     asks for it — by name; whose tab it is stays on the server;
//   · a text document (D119) knows no pencil: everyone edits as before.
// The real hub with a memory store; time is Vitest's fake clock.
import * as Y from "yjs";
import {
  NotHolderError,
  PENCIL_GONE_MS,
  PENCIL_IDLE_MS,
  createDocumentHub,
  pencilView,
  type DocumentHub,
  type HubEvent,
  type Subscriber,
} from "@/skillklan/documents/hub";

const DOC = "schema-1";
const ANNA: Subscriber = { key: "u-anna:11", clientId: 11, name: "Анна" };
const OLENA: Subscriber = { key: "u-olena:22", clientId: 22, name: "Олена" };

let hub: DocumentHub;
const events = new Map<string, HubEvent[]>();
const listenerOf = (who: Subscriber) => (event: HubEvent) => events.get(who.key)!.push(event);
const listeners = new Map<string, (event: HubEvent) => void>();

async function open(who: Subscriber) {
  events.set(who.key, events.get(who.key) ?? []);
  const listener = listenerOf(who);
  listeners.set(who.key, listener);
  return hub.subscribe(DOC, who, listener);
}
const close = (who: Subscriber) => hub.unsubscribe(DOC, who, listeners.get(who.key)!);
const lastPencil = (who: Subscriber) =>
  [...events.get(who.key)!].reverse().find((e): e is Extract<HubEvent, { type: "pencil" }> => e.type === "pencil")?.pencil;

// An edit of the schema: the whole XML in the «bpmn» text of the Y.Doc.
function edit(xml: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getText("bpmn").insert(0, xml);
  const update = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return update;
}
const schemaText = async (who: Subscriber) => {
  const first = await hub.subscribe(DOC, who, () => {});
  const doc = new Y.Doc();
  Y.applyUpdate(doc, first.state);
  const text = doc.getText("bpmn").toString();
  doc.destroy();
  return text;
};

beforeEach(async () => {
  vi.useFakeTimers();
  events.clear();
  listeners.clear();
  const saved = new Map<string, Uint8Array>();
  hub = createDocumentHub({ load: async (id) => saved.get(id) ?? null, save: async (id, s) => void saved.set(id, s) });
  await open(ANNA);
  await open(OLENA);
});

afterEach(async () => {
  await hub.reset();
  vi.useRealTimers();
});

describe("D122 — one person edits at a time", () => {
  it("whoever takes the free pencil edits; the other is refused and the schema stays as it was", async () => {
    expect(await hub.takePencil(DOC, ANNA)).toBe(true);
    await hub.applyUpdate(DOC, ANNA, edit("<anna/>"), { pencil: true });
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);
    await expect(hub.applyUpdate(DOC, OLENA, edit("<olena/>"), { pencil: true })).rejects.toBeInstanceOf(NotHolderError);
    expect(await schemaText(OLENA)).toBe("<anna/>");
  });

  it("the other sees the holder's edits as they happen", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.applyUpdate(DOC, ANNA, edit("<anna/>"), { pencil: true });
    expect(events.get(OLENA.key)!.some((e) => e.type === "update")).toBe(true);
  });

  it("nobody edits a schema while nobody holds the pencil (paired: with it — they do, above)", async () => {
    await expect(hub.applyUpdate(DOC, ANNA, edit("<anna/>"), { pencil: true })).rejects.toBeInstanceOf(NotHolderError);
  });

  it("«Завершити правку» frees it; then the other may take it", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.releasePencil(DOC, ANNA);
    expect(await hub.takePencil(DOC, OLENA)).toBe(true);
    await hub.applyUpdate(DOC, OLENA, edit("<olena/>"), { pencil: true });
    expect(await schemaText(ANNA)).toBe("<olena/>");
  });

  it("only the holder frees it: someone else's «Завершити правку» changes nothing", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.releasePencil(DOC, OLENA);
    expect(pencilView(await hub.pencil(DOC), ANNA.key)).toMatchObject({ holder: "Анна", mine: true });
  });

  it("a text document knows no pencil: anyone's edit goes in", async () => {
    await hub.applyUpdate(DOC, OLENA, edit("<text/>"), { pencil: false });
    expect(await schemaText(ANNA)).toBe("<text/>");
  });
});

describe("D156 — the pencil comes free by itself", () => {
  it("after 5 minutes with no edit by its holder", async () => {
    await hub.takePencil(DOC, ANNA);
    await vi.advanceTimersByTimeAsync(PENCIL_IDLE_MS - 1000);
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(lastPencil(OLENA)).toEqual({ holder: null, request: null });
    expect(await hub.takePencil(DOC, OLENA)).toBe(true);
    expect(PENCIL_IDLE_MS).toBe(5 * 60 * 1000);
  });

  it("an edit starts the 5 minutes again", async () => {
    await hub.takePencil(DOC, ANNA);
    await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    await hub.applyUpdate(DOC, ANNA, edit("<a/>"), { pencil: true });
    await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);
  });

  it("the holder's tab closed: free in about a minute; a stream reopened in time keeps it", async () => {
    await hub.takePencil(DOC, ANNA);
    await close(ANNA);
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS / 2);
    await open(ANNA);
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS);
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);

    await close(ANNA);
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS);
    expect(await hub.takePencil(DOC, OLENA)).toBe(true);
    expect(PENCIL_GONE_MS).toBeLessThanOrEqual(60 * 1000);
  });

  it("the minute counts from the LAST time the tab went away: gone, back, gone again — a full minute from then", async () => {
    await hub.takePencil(DOC, ANNA);
    await close(ANNA);
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS / 2);
    await open(ANNA);
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS / 4);
    await close(ANNA);
    // the first absence's minute is over now; the second's is not
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS / 2);
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);
    await vi.advanceTimersByTimeAsync(PENCIL_GONE_MS / 2);
    expect(await hub.takePencil(DOC, OLENA)).toBe(true);
  });
});

describe("the same person in a new tab (a reload)", () => {
  // A reload is a new tab; the old one's stream is gone. Waiting a minute for one's
  // own pencil would only be in the way — D158 protects the holder from others.
  const ANNA_RELOADED: Subscriber = { key: "u-anna:77", clientId: 77, name: "Анна" };

  it("takes their own pencil at once once the old tab is gone; someone else still waits", async () => {
    await hub.takePencil(DOC, ANNA);
    await close(ANNA);
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);
    await open(ANNA_RELOADED);
    expect(await hub.takePencil(DOC, ANNA_RELOADED)).toBe(true);
    await hub.applyUpdate(DOC, ANNA_RELOADED, edit("<anna/>"), { pencil: true });
  });

  it("«Попросити правку» from the new tab does the same: it is theirs at once", async () => {
    await hub.takePencil(DOC, ANNA);
    await close(ANNA);
    await open(ANNA_RELOADED);
    await hub.requestPencil(DOC, ANNA_RELOADED);
    expect(pencilView(await hub.pencil(DOC), ANNA_RELOADED.key)).toMatchObject({ holder: "Анна", mine: true, request: null });
  });

  it("not while the old tab is still open: two tabs of one person do not both edit", async () => {
    await hub.takePencil(DOC, ANNA);
    await open(ANNA_RELOADED);
    expect(await hub.takePencil(DOC, ANNA_RELOADED)).toBe(false);
  });
});

describe("D158 — «Попросити правку»", () => {
  it("the holder learns who asks; «Віддати» hands the pencil to them", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.requestPencil(DOC, OLENA);
    expect(pencilView(lastPencil(ANNA)!, ANNA.key)).toEqual({ holder: "Анна", mine: true, request: "Олена", requestMine: false });
    expect(pencilView(lastPencil(OLENA)!, OLENA.key)).toEqual({ holder: "Анна", mine: false, request: "Олена", requestMine: true });

    await hub.givePencil(DOC, ANNA);
    expect(pencilView(lastPencil(OLENA)!, OLENA.key)).toEqual({ holder: "Олена", mine: true, request: null, requestMine: false });
    await hub.applyUpdate(DOC, OLENA, edit("<olena/>"), { pencil: true });
    await expect(hub.applyUpdate(DOC, ANNA, edit("<anna/>"), { pencil: true })).rejects.toBeInstanceOf(NotHolderError);
  });

  it("asking does not take it: until the holder gives it, the one who asked cannot edit", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.requestPencil(DOC, OLENA);
    expect(await hub.takePencil(DOC, OLENA)).toBe(false);
    await expect(hub.applyUpdate(DOC, OLENA, edit("<olena/>"), { pencil: true })).rejects.toBeInstanceOf(NotHolderError);
  });

  it("only the holder gives it away", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.requestPencil(DOC, OLENA);
    await hub.givePencil(DOC, OLENA);
    expect(pencilView(await hub.pencil(DOC), ANNA.key)).toMatchObject({ holder: "Анна", mine: true });
  });

  it("not given — it still comes free after the holder's 5 quiet minutes, and the one who asked may take it", async () => {
    await hub.takePencil(DOC, ANNA);
    await hub.requestPencil(DOC, OLENA);
    await vi.advanceTimersByTimeAsync(PENCIL_IDLE_MS);
    expect(await hub.takePencil(DOC, OLENA)).toBe(true);
  });
});

describe("what the others are told", () => {
  it("every change of the pencil reaches everyone with the schema open, by name; tab keys never leave the server", async () => {
    await hub.takePencil(DOC, ANNA);
    expect(lastPencil(OLENA)).toBeDefined();
    const seen = pencilView(lastPencil(OLENA)!, OLENA.key);
    expect(seen).toEqual({ holder: "Анна", mine: false, request: null, requestMine: false });
    expect(JSON.stringify(seen)).not.toContain("u-anna");
  });

  it("someone who opens the schema later is told who holds it at once", async () => {
    await hub.takePencil(DOC, ANNA);
    const later: Subscriber = { key: "u-ivan:33", clientId: 33, name: "Іван" };
    const first = await open(later);
    expect(pencilView(first.pencil, later.key)).toMatchObject({ holder: "Анна", mine: false });
  });
});
