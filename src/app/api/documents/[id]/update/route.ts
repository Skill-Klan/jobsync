import { documentHub } from "@/skillklan/documents/server";
import { DocumentTooLargeError, InvalidUpdateError, NotHolderError, type Subscriber } from "@/skillklan/documents/hub";
import { isCrossSite, openDocument } from "@/skillklan/documents/session";
import {
  MAX_AWARENESS_BYTES,
  MAX_UPDATE_BYTES,
  base64Length,
  fromBase64,
  parseClientId,
} from "@/skillklan/documents/protocol";

// Shared documents (D119–D126): an edit and/or a cursor from one browser tab.
// A route handler, not a server action: it has its own size limit and is
// called many times a minute. JSON only — a cross-site page cannot send it
// without a CORS preflight, which nothing here answers; the access is the
// stream's, reused for up to GRANT_MS (session.ts). In a BPMN schema only the
// pencil's holder edits (D122): anyone else's edit — 409, and nothing changes.
export const dynamic = "force-dynamic";

const LIMIT = base64Length(MAX_UPDATE_BYTES) + base64Length(MAX_AWARENESS_BYTES) + 256;

const status = (code: number) => new Response(null, { status: code, headers: { "Cache-Control": "no-store" } });

function bytesOf(value: unknown): Uint8Array | null | undefined {
  if (value === undefined) return undefined;
  return fromBase64(value);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (isCrossSite(request)) return status(403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return status(415);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0 || length > LIMIT) return status(413);

  const { id } = await params;
  const opened = await openDocument(id, { fresh: false });
  if (!opened.ok) return status(opened.status);

  let body: { client?: unknown; update?: unknown; awareness?: unknown };
  try {
    const text = await request.text();
    if (text.length > LIMIT) return status(413);
    body = JSON.parse(text);
  } catch {
    return status(400);
  }
  if (typeof body !== "object" || body === null) return status(400);
  const clientId = parseClientId(body.client);
  const update = bytesOf(body.update);
  const awareness = bytesOf(body.awareness);
  if (clientId === null || update === null || awareness === null || (!update && !awareness)) return status(400);
  if ((update && update.length > MAX_UPDATE_BYTES) || (awareness && awareness.length > MAX_AWARENESS_BYTES)) {
    return status(413);
  }

  const who: Subscriber = { key: `${opened.viewer.userId}:${clientId}`, clientId, name: opened.viewer.name };
  try {
    if (update) await documentHub.applyUpdate(id, who, update, { pencil: opened.kind === "bpmn" });
    if (awareness) await documentHub.applyAwareness(id, who, awareness);
  } catch (error) {
    if (error instanceof DocumentTooLargeError) return status(413);
    if (error instanceof NotHolderError) return status(409);
    if (error instanceof InvalidUpdateError) return status(400);
    console.error("[documents] update failed", id);
    return status(500);
  }
  return status(204);
}
