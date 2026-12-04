import * as Y from "yjs";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import { MAX_AWARENESS_BYTES, MAX_DOCUMENT_BYTES } from "./protocol";

// Shared documents (D119–D126): the open documents of this process. One Y.Doc
// per document while someone has it open, the edits of each person passed to
// the others, and the document saved to the database a moment after it changes.
//
// One process holds them all: SkillKlan Job runs as one instance (SQLite, rules
// §3), so there is no second process to tell. Kept on globalThis: the stream and
// the POST are separate route bundles of that one process.
//
// Who may do what is decided before a call gets here (./access.ts); the hub
// trusts its caller and knows people only as a subscriber key and a name.

export type DocumentStore = {
  load(id: string): Promise<Uint8Array | null>;
  save(id: string, state: Uint8Array): Promise<void>;
};

export type HubEvent =
  | { type: "update"; data: Uint8Array }
  | { type: "awareness"; data: Uint8Array }
  // The comments of the document changed (stored in the database, not in the
  // Y.Doc): the browsers load them again.
  | { type: "comments" }
  // Who holds the pencil of a schema, and who asks for it, changed.
  | { type: "pencil"; pencil: PencilState }
  // The document was deleted: everyone who has it open is dropped.
  | { type: "gone" };
export type Listener = (event: HubEvent) => void;

// A person in one browser tab: `${userId}:${clientId}`.
export type Subscriber = { key: string; clientId: number; name: string };

// After the last change, wait this long for more before saving; never longer
// than SAVE_MAX_WAIT_MS since the first unsaved change.
export const SAVE_DEBOUNCE_MS = 1000;
export const SAVE_MAX_WAIT_MS = 10 * 1000;
// Nobody has the document open this long → saved and dropped from memory.
export const IDLE_UNLOAD_MS = 60 * 1000;

type Room = {
  id: string;
  doc: Y.Doc;
  awareness: Awareness;
  listeners: Map<string, Listener>;
  // The awareness client ids each subscriber speaks for.
  clientsOf: Map<string, Set<number>>;
  dirty: boolean;
  // Bytes of the document as last encoded, plus every edit applied since — an
  // upper bound, so the size guard needs no encoding per edit.
  size: number;
  firstUnsavedAt: number | null;
  saveTimer: ReturnType<typeof setTimeout> | null;
  unloadTimer: ReturnType<typeof setTimeout> | null;
  saving: Promise<void>;
  pencil: PencilState;
  pencilIdle: ReturnType<typeof setTimeout> | null;
  // A holder's or an asker's stream ended: they are forgotten unless it comes back.
  goneTimers: Map<string, ReturnType<typeof setTimeout>>;
};

export type DocumentHub = ReturnType<typeof createDocumentHub>;

export class DocumentTooLargeError extends Error {}
export class NotHolderError extends Error {}

// A BPMN schema (D122, D154–D158) is edited by one tab at a time — whoever holds
// the «pencil». The hub keeps it in memory with the room: who holds it, who asks
// for it. Free again after PENCIL_IDLE_MS with no edit by its holder (D156), or
// PENCIL_GONE_MS after the holder's stream ended and did not come back (a stream
// reopens every few minutes on purpose, within a second).
export const PENCIL_IDLE_MS = 5 * 60 * 1000;
export const PENCIL_GONE_MS = 60 * 1000;

type PencilPerson = { key: string; name: string };
export type PencilState = { holder: PencilPerson | null; request: PencilPerson | null };
// What a browser is told: names, and whether it is this tab — never the keys.
export type PencilView = { holder: string | null; mine: boolean; request: string | null; requestMine: boolean };

export function pencilView(state: PencilState, key: string): PencilView {
  return {
    holder: state.holder?.name ?? null,
    mine: state.holder?.key === key,
    request: state.request?.name ?? null,
    requestMine: state.request?.key === key,
  };
}
export class InvalidUpdateError extends Error {}

export function createDocumentHub(store: DocumentStore) {
  const rooms = new Map<string, Promise<Room>>();

  async function openRoom(id: string): Promise<Room> {
    let room = rooms.get(id);
    if (!room) {
      room = loadRoom(id);
      rooms.set(id, room);
      room.catch(() => rooms.delete(id));
    }
    return room;
  }

  async function loadRoom(id: string): Promise<Room> {
    const doc = new Y.Doc();
    const saved = await store.load(id);
    if (saved && saved.length > 0) Y.applyUpdate(doc, saved);
    const awareness = new Awareness(doc);
    // The server is nobody in the document.
    awareness.setLocalState(null);
    const room: Room = {
      id,
      doc,
      awareness,
      listeners: new Map(),
      clientsOf: new Map(),
      dirty: false,
      size: saved?.length ?? 0,
      firstUnsavedAt: null,
      saveTimer: null,
      unloadTimer: null,
      saving: Promise.resolve(),
      pencil: { holder: null, request: null },
      pencilIdle: null,
      goneTimers: new Map(),
    };
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      broadcast(room, { type: "update", data: update }, origin);
      scheduleSave(room);
    });
    awareness.on(
      "update",
      ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
        const changed = [...added, ...updated, ...removed];
        if (changed.length === 0) return;
        broadcast(room, { type: "awareness", data: encodeAwarenessUpdate(awareness, changed) }, origin);
      },
    );
    scheduleUnload(room);
    return room;
  }

  function broadcast(room: Room, event: HubEvent, origin: unknown) {
    for (const [key, listener] of room.listeners) {
      if (key === origin) continue;
      try {
        listener(event);
      } catch {
        // a closed stream; it unsubscribes itself
      }
    }
  }

  function scheduleSave(room: Room) {
    room.dirty = true;
    const now = Date.now();
    room.firstUnsavedAt ??= now;
    if (room.saveTimer) clearTimeout(room.saveTimer);
    const wait = Math.max(0, Math.min(SAVE_DEBOUNCE_MS, room.firstUnsavedAt + SAVE_MAX_WAIT_MS - now));
    room.saveTimer = setTimeout(() => void save(room), wait);
  }

  function save(room: Room): Promise<void> {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    room.saveTimer = null;
    room.saving = room.saving.then(async () => {
      if (!room.dirty) return;
      room.dirty = false;
      room.firstUnsavedAt = null;
      try {
        const state = Y.encodeStateAsUpdate(room.doc);
        room.size = state.length;
        await store.save(room.id, state);
      } catch {
        // Kept in memory and tried again; the browsers keep their copy too and
        // send what the server lacks on their next sync.
        console.error("[documents] save failed", room.id);
        scheduleSave(room);
      }
    });
    return room.saving;
  }

  function scheduleUnload(room: Room) {
    if (room.unloadTimer) clearTimeout(room.unloadTimer);
    room.unloadTimer = null;
    if (room.listeners.size > 0) return;
    room.unloadTimer = setTimeout(() => void unload(room), IDLE_UNLOAD_MS);
  }

  async function unload(room: Room) {
    if (room.listeners.size > 0) return;
    await save(room);
    if (room.listeners.size > 0 || room.dirty) return;
    stopPencilTimers(room);
    room.awareness.destroy();
    room.doc.destroy();
    rooms.delete(room.id);
  }

  function pencilChanged(room: Room) {
    const pencil = { holder: room.pencil.holder, request: room.pencil.request };
    broadcast(room, { type: "pencil", pencil }, null);
  }

  function setHolder(room: Room, holder: PencilPerson | null) {
    if (room.pencilIdle) clearTimeout(room.pencilIdle);
    room.pencilIdle = null;
    room.pencil = { holder, request: holder && room.pencil.request?.key !== holder.key ? room.pencil.request : null };
    if (!holder) room.pencil.request = null;
    if (holder) restartIdle(room);
    pencilChanged(room);
  }

  function restartIdle(room: Room) {
    if (room.pencilIdle) clearTimeout(room.pencilIdle);
    room.pencilIdle = setTimeout(() => {
      room.pencilIdle = null;
      if (room.pencil.holder) setHolder(room, null);
    }, PENCIL_IDLE_MS);
  }

  // A free pencil — or the same person's own from a tab that is gone (a reload):
  // taken back at once; anyone else waits (D158). A key is `${userId}:${clientId}`.
  function mayTake(room: Room, who: Subscriber): boolean {
    const holder = room.pencil.holder;
    if (!holder) return true;
    const samePerson = holder.key.split(":")[0] === who.key.split(":")[0];
    return samePerson && !room.listeners.has(holder.key);
  }

  function stopPencilTimers(room: Room) {
    if (room.pencilIdle) clearTimeout(room.pencilIdle);
    room.pencilIdle = null;
    for (const timer of room.goneTimers.values()) clearTimeout(timer);
    room.goneTimers.clear();
  }

  // A subscriber's cursor and name: only for their own client id, with the
  // name the server knows — a browser cannot speak for someone else. `null` —
  // nothing new in it (Yjs ignores a state no newer than one it has, such as
  // the very first, clock 0).
  function sanitizeAwareness(update: Uint8Array, who: Subscriber): Uint8Array | null {
    if (update.length > MAX_AWARENESS_BYTES) throw new InvalidUpdateError("awareness too large");
    const scratch = new Awareness(new Y.Doc());
    scratch.setLocalState(null);
    try {
      try {
        applyAwarenessUpdate(scratch, update, null);
      } catch {
        throw new InvalidUpdateError("malformed awareness");
      }
      const clients = [...scratch.meta.keys()].filter((id) => id !== scratch.clientID);
      if (clients.length === 0) return null;
      if (clients.length !== 1 || clients[0] !== who.clientId) throw new InvalidUpdateError("foreign client id");
      const state = scratch.states.get(who.clientId);
      const states = new Map<number, Record<string, unknown>>();
      if (state) states.set(who.clientId, cleanState(state, who.name));
      return encodeAwarenessUpdate(scratch, [who.clientId], states);
    } finally {
      scratch.destroy();
      scratch.doc.destroy();
    }
  }

  return {
    // Open the document for a subscriber: what they get first (the whole
    // document, who is in it), and from then on everyone else's changes.
    async subscribe(id: string, who: Subscriber, listener: Listener) {
      const room = await openRoom(id);
      room.listeners.set(who.key, listener);
      const gone = room.goneTimers.get(who.key);
      if (gone) clearTimeout(gone);
      room.goneTimers.delete(who.key);
      scheduleUnload(room);
      const present = [...room.awareness.getStates().keys()];
      return {
        state: Y.encodeStateAsUpdate(room.doc),
        awareness: encodeAwarenessUpdate(room.awareness, present),
        pencil: { holder: room.pencil.holder, request: room.pencil.request } as PencilState,
      };
    },

    // The tab closed or the stream ended: their cursor disappears for the others.
    async unsubscribe(id: string, who: Subscriber, listener: Listener) {
      const room = await rooms.get(id);
      if (!room || room.listeners.get(who.key) !== listener) return;
      room.listeners.delete(who.key);
      const clients = room.clientsOf.get(who.key);
      room.clientsOf.delete(who.key);
      if (clients && clients.size > 0) removeAwarenessStates(room.awareness, [...clients], who.key);
      if (room.pencil.holder?.key === who.key || room.pencil.request?.key === who.key) {
        room.goneTimers.set(
          who.key,
          setTimeout(() => {
            room.goneTimers.delete(who.key);
            if (room.listeners.has(who.key)) return;
            if (room.pencil.holder?.key === who.key) setHolder(room, null);
            else if (room.pencil.request?.key === who.key) {
              room.pencil = { ...room.pencil, request: null };
              pencilChanged(room);
            }
          }, PENCIL_GONE_MS),
        );
      }
      scheduleUnload(room);
    },

    // An edit from a subscriber. Throws on a malformed update or a document
    // that is already too large.
    // `pencil` — a schema: only the pencil's holder edits (D122), and each edit
    // starts the holder's 5 minutes again (D156).
    async applyUpdate(id: string, who: Subscriber, update: Uint8Array, options: { pencil: boolean } = { pencil: false }) {
      const room = await openRoom(id);
      if (options.pencil && room.pencil.holder?.key !== who.key) throw new NotHolderError(id);
      if (room.size + update.length > MAX_DOCUMENT_BYTES) {
        room.size = Y.encodeStateAsUpdate(room.doc).length;
        if (room.size + update.length > MAX_DOCUMENT_BYTES) throw new DocumentTooLargeError(id);
      }
      try {
        Y.applyUpdate(room.doc, update, who.key);
      } catch {
        throw new InvalidUpdateError("malformed update");
      }
      room.size += update.length;
      if (options.pencil) restartIdle(room);
      scheduleUnload(room);
    },

    async applyAwareness(id: string, who: Subscriber, update: Uint8Array) {
      const room = await openRoom(id);
      const clean = sanitizeAwareness(update, who);
      if (!clean) return;
      let clients = room.clientsOf.get(who.key);
      if (!clients) room.clientsOf.set(who.key, (clients = new Set()));
      clients.add(who.clientId);
      applyAwarenessUpdate(room.awareness, clean, who.key);
      scheduleUnload(room);
    },

    // Tell everyone who has the document open that its comments changed. A
    // document nobody has open is not loaded for it.
    notify(id: string, event: { type: "comments" }) {
      const pending = rooms.get(id);
      if (!pending) return;
      void pending.then((room) => broadcast(room, event, null)).catch(() => {});
    },

    // The document was deleted (D161): everyone who has it open is told and
    // dropped; what it holds is saved first — it may be restored.
    async drop(id: string) {
      const pending = rooms.get(id);
      if (!pending) return;
      const room = await pending.catch(() => null);
      if (!room) return;
      broadcast(room, { type: "gone" }, null);
      await save(room);
      if (room.saveTimer) clearTimeout(room.saveTimer);
      if (room.unloadTimer) clearTimeout(room.unloadTimer);
      stopPencilTimers(room);
      room.listeners.clear();
      room.awareness.destroy();
      room.doc.destroy();
      rooms.delete(id);
    },

    // Save everything now (tests; a graceful stop).
    async flush() {
      for (const room of rooms.values()) await save(await room);
    },

    // Drop every room without saving (tests).
    async reset() {
      for (const pending of rooms.values()) {
        const room = await pending.catch(() => null);
        if (!room) continue;
        if (room.saveTimer) clearTimeout(room.saveTimer);
        if (room.unloadTimer) clearTimeout(room.unloadTimer);
        stopPencilTimers(room);
        room.awareness.destroy();
        room.doc.destroy();
      }
      rooms.clear();
    },

    async pencil(id: string): Promise<PencilState> {
      const room = await openRoom(id);
      return { holder: room.pencil.holder, request: room.pencil.request };
    },

    // «Правити»: only a free pencil is taken — nobody takes it from its holder (D158).
    async takePencil(id: string, who: Subscriber): Promise<boolean> {
      const room = await openRoom(id);
      if (room.pencil.holder?.key === who.key) return true;
      if (!mayTake(room, who)) return false;
      setHolder(room, { key: who.key, name: who.name });
      return true;
    },

    // «Завершити правку» — by its holder only.
    async releasePencil(id: string, who: Subscriber) {
      const room = await openRoom(id);
      if (room.pencil.holder?.key === who.key) setHolder(room, null);
    },

    // «Попросити правку»: the holder is told who asks (D158); a free pencil is
    // simply taken instead.
    async requestPencil(id: string, who: Subscriber) {
      const room = await openRoom(id);
      if (room.pencil.holder?.key !== who.key && mayTake(room, who)) {
        setHolder(room, { key: who.key, name: who.name });
        return;
      }
      if (!room.pencil.holder || room.pencil.holder.key === who.key || room.pencil.request?.key === who.key) return;
      room.pencil = { ...room.pencil, request: { key: who.key, name: who.name } };
      pencilChanged(room);
    },

    // «Віддати»: the holder hands the pencil to the one who asked — if they are
    // still here; otherwise it is simply free.
    async givePencil(id: string, who: Subscriber) {
      const room = await openRoom(id);
      if (room.pencil.holder?.key !== who.key) return;
      const next = room.pencil.request && room.listeners.has(room.pencil.request.key) ? room.pencil.request : null;
      setHolder(room, next);
    },

    isOpen(id: string) {
      return rooms.has(id);
    },
  };
}

function cleanState(state: Record<string, unknown>, name: string): Record<string, unknown> {
  const user = (state.user ?? {}) as { color?: unknown };
  const color = typeof user.color === "string" && /^#[0-9a-fA-F]{6}$/.test(user.color) ? user.color : "#6b7280";
  const cursor = state.cursor && typeof state.cursor === "object" ? state.cursor : null;
  return { user: { name, color }, cursor };
}
