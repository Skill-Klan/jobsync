import { protectedResourceMetadata, publicOrigin } from "@/skillklan/claude/oauth";

// RFC 9728: where Claude learns who issues tokens for /api/mcp
// (src/skillklan/claude/oauth.ts). Public — it names addresses, nothing more.
export const dynamic = "force-dynamic";

export function GET(): Response {
  const origin = publicOrigin();
  if (!origin) return new Response(null, { status: 503 });
  return Response.json(protectedResourceMetadata(origin), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
