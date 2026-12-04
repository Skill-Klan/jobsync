// Shared documents (owner 2026-12-02, D119–D126): how a browser and this app
// exchange the edits of one document. Pure and shared by server and browser.
//
// The owner chose «усе в Job» (2026-12-02): no separate server and no change on
// Server2, so no WebSocket — nginx there passes plain HTTP only. Instead:
//   · the browser opens a stream (Server-Sent Events) and gets, first, the
//     whole document and who is in it, then every edit of the others;
//   · the browser sends its own edits with ordinary POST requests.
// Edits are Yjs updates: they merge in any order, so a lost or repeated message
// is repaired by the next full sync.

// The stream ends after this long and the browser opens it again — and with
// it the access is checked again. Together with the 30 s a backend answer is
// shared (ACCESS_SHARE_MS), a person who lost access is out within 5 minutes
// (rules §3.4).
export const STREAM_MAX_MS = 4 * 60 * 1000;

// Within the 100 s Cloudflare keeps an idle connection, and nginx's 120 s.
export const HEARTBEAT_MS = 25 * 1000;

// What the browser waits before opening the stream again after it ended.
export const STREAM_RETRY_MS = 1000;

// One POST: an edit (a paste of a long text included) and a cursor.
export const MAX_UPDATE_BYTES = 512 * 1024;
export const MAX_AWARENESS_BYTES = 4 * 1024;
// A document this large takes no more edits: a guard against a runaway client,
// far above any real requirements document.
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

// What a shared document is (D154): a text written together, or a BPMN schema
// edited by one person at a time (D122). A schema keeps its BPMN XML in the Y.Doc's
// «schema» map, under «xml» — a map value is replaced whole, so the old XML is not
// kept around as deleted text.
export const DOCUMENT_KINDS = ["text", "bpmn"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const BPMN_MAP = "schema";
export const BPMN_XML = "xml";
// A .bpmn file opened from disk: well above a real diagram, within one edit.
export const BPMN_FILE_MAX_BYTES = 400 * 1024;

// No kind given — a text, as before; anything else unknown — `null`.
export function parseKind(raw: unknown): DocumentKind | null {
  if (raw === undefined) return "text";
  return (DOCUMENT_KINDS as readonly unknown[]).includes(raw) ? (raw as DocumentKind) : null;
}

// What a POST to the pencil may ask (D122, D158).
export const PENCIL_ACTIONS = ["take", "release", "request", "give"] as const;
export type PencilAction = (typeof PENCIL_ACTIONS)[number];

// The title a mentor gives a document.
export const TITLE_MAX = 200;

// The origin of changes that came from the server, so they are not sent back.
export const REMOTE_ORIGIN = "skillklan-remote";

// A Yjs client id: a positive 32-bit integer.
export function parseClientId(raw: unknown): number | null {
  const n = typeof raw === "string" && /^[0-9]{1,10}$/.test(raw) ? Number(raw) : raw;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 0xffffffff ? n : null;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

// `null` — not base64.
export function fromBase64(text: unknown): Uint8Array | null {
  if (typeof text !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 !== 0) return null;
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

// The size of base64 text for this many bytes.
export function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

// An empty Yjs update (no structs, no deletions) — nothing to send.
export function isEmptyUpdate(update: Uint8Array): boolean {
  return update.length <= 2 && update.every((b) => b === 0);
}

// What the stream sends.
// `pencil` — a schema only: who holds it (names, and whether it is this tab).
export type SyncMessage = {
  state: string;
  awareness: string;
  pencil?: { holder: string | null; mine: boolean; request: string | null; requestMine: boolean };
};

// What a POST carries: an edit, a cursor/presence change, or both.
export type ClientMessage = { client: number; update?: string; awareness?: string };

export function formatEvent(event: string, data: string): string {
  return `event: ${event}\ndata: ${data}\n\n`;
}
