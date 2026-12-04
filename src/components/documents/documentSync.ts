import * as Y from "yjs";
import {
  type Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import {
  type ClientMessage,
  type SyncMessage,
  REMOTE_ORIGIN,
  fromBase64,
  isEmptyUpdate,
  toBase64,
} from "@/skillklan/documents/protocol";

// Shared documents (D119–D126): the browser's side of protocol.ts. Keeps one
// Y.Doc in step with the server — the stream brings the others' edits, POSTs
// carry this tab's — and says how it stands, for the line under the title.
//
// Nothing is lost while the connection is down: unsent edits stay in the queue
// and are retried, and every (re)opened stream starts with the server's whole
// document, after which this tab sends whatever the server does not have yet.

export type SyncStatus = "connecting" | "saving" | "saved" | "offline" | "closed";
export type SyncState = { status: SyncStatus; synced: boolean };

type EventSourceLike = {
  readyState: number;
  onerror: ((this: EventSourceLike, ev: Event) => unknown) | null;
  addEventListener(type: string, listener: (ev: MessageEvent) => void): void;
  close(): void;
};

export type SyncDeps = {
  fetch: (url: string, init: RequestInit) => Promise<{ status: number }>;
  openStream: (url: string) => EventSourceLike;
};

const CLOSED = 2;
// The stream ends every few minutes on purpose and opens again within a
// second; «Підключаюсь…» shows only if that takes longer.
const RECONNECT_GRACE_MS = 3000;
const BATCH_MS = 50;
const RETRY_MAX_MS = 10 * 1000;

const browserDeps: SyncDeps = {
  fetch: (url, init) => fetch(url, init),
  openStream: (url) => new EventSource(url) as unknown as EventSourceLike,
};

export class DocumentSync {
  private state: SyncState = { status: "connecting", synced: false };
  private source: EventSourceLike | null = null;
  private queue: Uint8Array[] = [];
  private awarenessPending = false;
  private inFlight = false;
  private retryMs = 0;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  // Called when the document's comments changed (another participant, or a
  // reconnect that may have missed the signal): the panel loads them again.
  onComments: (() => void) | null = null;
  // A BPMN schema (D122): who holds the pencil, at once and on every change.
  onPencil: ((pencil: NonNullable<SyncMessage["pencil"]>) => void) | null = null;
  // An edit the server refused because the pencil is not this tab's (409): the
  // tab's copy now differs from the server's — the caller starts it again.
  onRejected: (() => void) | null = null;

  constructor(
    private readonly docId: string,
    private readonly doc: Y.Doc,
    private readonly awareness: Awareness,
    private readonly onState: (state: SyncState) => void,
    private readonly deps: SyncDeps = browserDeps,
  ) {}

  start() {
    this.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
    this.open();
  }

  stop() {
    this.stopped = true;
    this.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    this.source?.close();
    this.source = null;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.graceTimer) clearTimeout(this.graceTimer);
  }

  // Read through a method: the state changes while a request is awaited.
  private isClosed() {
    return this.state.status === "closed";
  }

  private base() {
    return `/api/documents/${encodeURIComponent(this.docId)}`;
  }

  private set(next: Partial<SyncState>) {
    const merged = { ...this.state, ...next };
    if (merged.status === this.state.status && merged.synced === this.state.synced) return;
    this.state = merged;
    this.onState(merged);
  }

  private open() {
    const source = this.deps.openStream(`${this.base()}/stream?client=${this.doc.clientID}`);
    this.source = source;
    source.addEventListener("sync", (event) => this.onSync(event.data));
    source.addEventListener("update", (event) => {
      const update = fromBase64(event.data);
      if (update) Y.applyUpdate(this.doc, update, REMOTE_ORIGIN);
    });
    source.addEventListener("comments", () => this.onComments?.());
    source.addEventListener("pencil", (event) => {
      try {
        this.onPencil?.(JSON.parse(event.data));
      } catch {
        // a malformed message changes nothing
      }
    });
    source.addEventListener("awareness", (event) => {
      const update = fromBase64(event.data);
      if (update) applyAwarenessUpdate(this.awareness, update, REMOTE_ORIGIN);
    });
    source.onerror = () => {
      if (this.stopped || this.source !== source) return;
      if (source.readyState === CLOSED) {
        // The server refused (access gone, switched off) — the browser will
        // not try again on its own.
        this.close();
        return;
      }
      this.graceTimer ??= setTimeout(() => {
        this.graceTimer = null;
        if (this.state.status !== "closed") this.set({ status: "connecting" });
      }, RECONNECT_GRACE_MS);
    };
  }

  private close() {
    this.set({ status: "closed" });
    this.source?.close();
    const others = [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID);
    if (others.length) removeAwarenessStates(this.awareness, others, REMOTE_ORIGIN);
  }

  private onSync(data: string) {
    let message: SyncMessage;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    const state = fromBase64(message.state);
    const present = fromBase64(message.awareness);
    if (!state) return;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
    // Cursors from before a reconnect may be gone: take the server's list anew.
    const others = [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID);
    if (others.length) removeAwarenessStates(this.awareness, others, REMOTE_ORIGIN);
    Y.applyUpdate(this.doc, state, REMOTE_ORIGIN);
    if (present) applyAwarenessUpdate(this.awareness, present, REMOTE_ORIGIN);
    // What this tab has and the server does not: edits made while offline, or
    // lost when the server restarted before saving them.
    const missing = Y.encodeStateAsUpdate(this.doc, Y.encodeStateVectorFromUpdate(state));
    if (!isEmptyUpdate(missing) && addsToServer(missing, state)) this.queue.push(missing);
    // The server forgot this tab's cursor when the previous stream ended.
    this.awarenessPending = this.awareness.getLocalState() !== null;
    this.retryMs = 0;
    this.set({ synced: true, status: this.queue.length ? "saving" : "saved" });
    this.flushSoon(0);
    if (message.pencil) this.onPencil?.(message.pencil);
    // A signal sent while the stream was closed is lost; ask again.
    this.onComments?.();
  }

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    this.queue.push(update);
    if (this.state.synced && this.state.status !== "closed" && this.state.status !== "offline") {
      this.set({ status: "saving" });
    }
    this.flushSoon(BATCH_MS);
  };

  private onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin !== "local") return;
    if (![...added, ...updated, ...removed].includes(this.doc.clientID)) return;
    this.awarenessPending = true;
    this.flushSoon(BATCH_MS);
  };

  private flushSoon(delay: number) {
    if (this.flushTimer || this.stopped) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, delay);
  }

  private async flush() {
    if (this.inFlight || this.stopped || !this.state.synced || this.state.status === "closed") return;
    const updates = this.queue;
    const sendAwareness = this.awarenessPending;
    if (updates.length === 0 && !sendAwareness) return;
    this.queue = [];
    this.awarenessPending = false;
    const update = updates.length ? Y.mergeUpdates(updates) : null;
    const body: ClientMessage = { client: this.doc.clientID };
    if (update) body.update = toBase64(update);
    if (sendAwareness) body.awareness = toBase64(encodeAwarenessUpdate(this.awareness, [this.doc.clientID]));

    this.inFlight = true;
    let status: number;
    try {
      ({ status } = await this.deps.fetch(`${this.base()}/update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "same-origin",
      }));
    } catch {
      status = 0;
    }
    this.inFlight = false;
    if (this.stopped) return;

    if (status === 204) {
      this.retryMs = 0;
      if (this.queue.length || this.awarenessPending) this.flushSoon(0);
      else if (!this.isClosed()) this.set({ status: "saved" });
      return;
    }
    if (status === 409) {
      // Not this tab's pencil (D122): the edit will never be taken — dropped,
      // and the tab starts again from the server's copy.
      this.queue = [];
      this.retryMs = 0;
      if (!this.isClosed()) this.set({ status: "saved" });
      this.onRejected?.();
      return;
    }
    // Not sent: back to the front of the queue, in order.
    if (update) this.queue.unshift(update);
    if (sendAwareness) this.awarenessPending = true;
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
      // Access is gone, the part is switched off, or the server will never take
      // this edit (too large): sending it again would not help.
      this.close();
      return;
    }
    // No network, the server restarting (5xx), too many requests — try again.
    this.set({ status: "offline" });
    this.retryMs = Math.min(RETRY_MAX_MS, Math.max(1000, this.retryMs * 2));
    this.flushSoon(this.retryMs);
  }
}

// Whether `missing` holds anything the server's `state` lacks. Yjs puts the whole
// delete set into every diff, deletions the server already has included: sent back,
// they change nothing in a text, but in a BPMN schema they are an edit from someone
// without the pencil — refused (D122), and the tab would start again forever.
function addsToServer(missing: Uint8Array, state: Uint8Array): boolean {
  const { structs, ds } = Y.decodeUpdate(missing);
  if (structs.length > 0) return true;
  const known = Y.decodeUpdate(state).ds.clients;
  for (const [client, items] of ds.clients) {
    const have = [...(known.get(client) ?? [])].sort((a, b) => a.clock - b.clock);
    for (const { clock, len } of items) {
      let at = clock;
      for (const h of have) {
        if (h.clock <= at && h.clock + h.len > at) at = h.clock + h.len;
        if (at >= clock + len) break;
      }
      if (at < clock + len) return true;
    }
  }
  return false;
}
