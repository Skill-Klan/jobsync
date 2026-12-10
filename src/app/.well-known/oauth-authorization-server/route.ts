import { authorizationServerMetadata, publicOrigin } from "@/skillklan/claude/oauth";

// RFC 8414: the addresses of Job's own OAuth server for the student's Claude
// (src/skillklan/claude/oauth.ts).
export const dynamic = "force-dynamic";

export function GET(): Response {
  const origin = publicOrigin();
  if (!origin) return new Response(null, { status: 503 });
  return Response.json(authorizationServerMetadata(origin), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
