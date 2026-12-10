import { registerClient } from "@/skillklan/claude/oauth";

// Dynamic client registration (RFC 7591): Claude registers itself before the
// student is asked anything. Only Claude's callback addresses are accepted,
// so a registration elsewhere cannot receive a student's code
// (src/skillklan/claude/oauth.ts).
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "invalid_client_metadata", error_description: "JSON body expected" },
      { status: 400 },
    );
  }
  const result = await registerClient(body);
  return result.ok
    ? Response.json(result.client, { status: 201, headers: { "Cache-Control": "no-store" } })
    : Response.json(result.body, { status: result.status });
}
