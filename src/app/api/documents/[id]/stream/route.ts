import { documentHub } from "@/skillklan/documents/server";
import { pencilView, type Listener, type Subscriber } from "@/skillklan/documents/hub";
import { isCrossSite, openDocument } from "@/skillklan/documents/session";
import {
  HEARTBEAT_MS,
  STREAM_MAX_MS,
  STREAM_RETRY_MS,
  formatEvent,
  parseClientId,
  toBase64,
} from "@/skillklan/documents/protocol";

// Shared documents (D119–D126): the stream of one document for one browser tab
// (Server-Sent Events, see protocol.ts). First the whole document and who is
// in it («sync»), then the others' edits («update») and cursors («awareness»),
// and «comments» when the comments changed (the browser loads them again). A BPMN
// schema also says who holds its pencil — in «sync» and as «pencil» on every
// change (D122, D158) — by name, and whether it is this tab.
// The access is checked afresh on every opening, and the stream ends after
// STREAM_MAX_MS so the browser opens it — and the check — again. Refused →
// an HTTP error, after which the browser's EventSource gives up.
export const dynamic = "force-dynamic";

const HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform: neither Next's compression nor Cloudflare may hold the
  // stream back to compress it; X-Accel-Buffering: nginx passes it at once.
  "Cache-Control": "no-cache, no-store, no-transform",
  "X-Accel-Buffering": "no",
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (isCrossSite(request)) return new Response(null, { status: 403 });
  const { id } = await params;
  const clientId = parseClientId(new URL(request.url).searchParams.get("client"));
  if (clientId === null) return new Response(null, { status: 400 });
  const opened = await openDocument(id, { fresh: true });
  if (!opened.ok) return new Response(null, { status: opened.status, headers: { "Cache-Control": "no-store" } });

  const who: Subscriber = { key: `${opened.viewer.userId}:${clientId}`, clientId, name: opened.viewer.name };
  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const listener: Listener = (event) => {
        // Deleted (D161): the stream ends; reopening it is refused, and the tab stops.
        if (event.type === "gone") stop();
        else if (event.type === "comments") send(formatEvent("comments", "1"));
        else if (event.type === "pencil") {
          if (opened.kind === "bpmn") send(formatEvent("pencil", JSON.stringify(pencilView(event.pencil, who.key))));
        } else send(formatEvent(event.type, toBase64(event.data)));
      };
      const beat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      const end = setTimeout(() => stop(), STREAM_MAX_MS);
      stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(beat);
        clearTimeout(end);
        request.signal.removeEventListener("abort", stop);
        void documentHub.unsubscribe(id, who, listener);
        try {
          controller.close();
        } catch {
          // already closed by the browser
        }
      };
      request.signal.addEventListener("abort", stop);
      try {
        const first = await documentHub.subscribe(id, who, listener);
        send(`retry: ${STREAM_RETRY_MS}\n\n`);
        send(
          formatEvent(
            "sync",
            JSON.stringify({
              state: toBase64(first.state),
              awareness: toBase64(first.awareness),
              ...(opened.kind === "bpmn" ? { pencil: pencilView(first.pencil, who.key) } : {}),
            }),
          ),
        );
      } catch {
        console.error("[documents] stream could not open", id);
        stop();
      }
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, { headers: HEADERS });
}
