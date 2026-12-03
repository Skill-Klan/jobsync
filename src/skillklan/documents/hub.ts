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
  | { type: "comments" };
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
};

export type DocumentHub = ReturnType<typeof createDocumentHub>;

export class DocumentTooLargeError extends Error {}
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
    room.awareness.destroy();
    room.doc.destroy();
    rooms.delete(room.id);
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
      scheduleUnload(room);
      const present = [...room.awareness.getStates().keys()];
      return {
        state: Y.encodeStateAsUpdate(room.doc),
        awareness: encodeAwarenessUpdate(room.awareness, present),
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
      scheduleUnload(room);
    },

    // An edit from a subscriber. Throws on a malformed update or a document
    // that is already too large.
    async applyUpdate(id: string, who: Subscriber, update: Uint8Array) {
      const room = await openRoom(id);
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
        room.awareness.destroy();
        room.doc.destroy();
      }
      rooms.clear();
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
