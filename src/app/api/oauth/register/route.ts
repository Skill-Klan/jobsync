import { isFeatureOff } from "@/skillklan/featureFlags";
import { registerClient } from "@/skillklan/claude/oauth";

// Dynamic client registration (RFC 7591): Claude registers itself before the
// student is asked anything. Only Claude's callback addresses are accepted,
// so a registration elsewhere cannot receive a student's code
// (src/skillklan/claude/oauth.ts).
export const dynamic = "force-dynamic";

// The visitor's address behind Cloudflare and nginx: Cloudflare's header
// first (nginx admits only Cloudflare), then the first forwarded address.
function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export async function POST(request: Request): Promise<Response> {
  if (await isFeatureOff("claude")) {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "Claude is switched off in SkillKlan Job" },
      { status: 503 },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "invalid_client_metadata", error_description: "JSON body expected" },
      { status: 400 },
    );
  }
  const result = await registerClient(body, clientIp(request));
  return result.ok
    ? Response.json(result.client, { status: 201, headers: { "Cache-Control": "no-store" } })
    : Response.json(result.body, { status: result.status });
}
