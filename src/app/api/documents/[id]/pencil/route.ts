import { documentHub } from "@/skillklan/documents/server";
import { pencilView, type Subscriber } from "@/skillklan/documents/hub";
import { isCrossSite, openDocument } from "@/skillklan/documents/session";
import { PENCIL_ACTIONS, parseClientId, type PencilAction } from "@/skillklan/documents/protocol";

// The pencil of a BPMN schema (owner 2026-12-02/04, D122, D156, D158): one tab
// edits at a time. «take» («Правити») — only a free pencil; «release»
// («Завершити правку») and «give» («Віддати» — to the one who asked) — by its
// holder only; «request» («Попросити правку») tells the holder who asks. The
// answer is who holds it now, by name. A participant only (the stream's access,
// reused for up to GRANT_MS), this site only, a schema only.
export const dynamic = "force-dynamic";

const LIMIT = 256;
const json = (code: number, body: unknown) =>
  new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const status = (code: number) => new Response(null, { status: code, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (isCrossSite(request)) return status(403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return status(415);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0 || length > LIMIT) return status(413);

  const { id } = await params;
  const opened = await openDocument(id, { fresh: false });
  if (!opened.ok) return status(opened.status);
  // A text document has no pencil: as if there were no such thing here.
  if (opened.kind !== "bpmn") return status(404);

  let body: { client?: unknown; action?: unknown };
  try {
    body = JSON.parse(await request.text());
  } catch {
    return status(400);
  }
  const clientId = parseClientId(body?.client);
  const action = (PENCIL_ACTIONS as readonly unknown[]).includes(body?.action) ? (body.action as PencilAction) : null;
  if (clientId === null || !action) return status(400);

  const who: Subscriber = { key: `${opened.viewer.userId}:${clientId}`, clientId, name: opened.viewer.name };
  let refused = false;
  if (action === "take") refused = !(await documentHub.takePencil(id, who));
  else if (action === "release") await documentHub.releasePencil(id, who);
  else if (action === "request") await documentHub.requestPencil(id, who);
  else await documentHub.givePencil(id, who);
  return json(refused ? 409 : 200, pencilView(await documentHub.pencil(id), who.key));
}
