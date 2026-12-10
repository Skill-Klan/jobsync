import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { claudeAccess, takeCall } from "@/skillklan/claude/access";
import { buildServer } from "@/skillklan/claude/mcpServer";
import { bearerFrom, publicOrigin, resolveAccessToken } from "@/skillklan/claude/oauth";

// The MCP endpoint for the student's own Claude (owner 2026-12-10, D188,
// D189). Outside the NextAuth middleware (src/middleware.ts): Claude has no
// cookie, it brings a Bearer token from /api/oauth/token. Every call:
//   1. the token → whose it is (401, with where to get one, if none);
//   2. the `claude` switch is on and the student still has Job (403 if not);
//   3. at most CALLS_PER_MINUTE calls a minute (429);
//   4. a fresh server for this one request — stateless, no sessions to keep.
export const dynamic = "force-dynamic";

function unauthorized(origin: string, hadToken: boolean): Response {
  const metadata = `${origin}/.well-known/oauth-protected-resource`;
  const challenge = hadToken
    ? `Bearer resource_metadata="${metadata}", error="invalid_token"`
    : `Bearer resource_metadata="${metadata}"`;
  return Response.json(
    { error: "unauthorized" },
    { status: 401, headers: { "WWW-Authenticate": challenge } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const origin = publicOrigin();
  if (!origin) return new Response(null, { status: 503 });

  const raw = bearerFrom(request.headers.get("authorization"));
  const token = await resolveAccessToken(raw);
  if (!token) return unauthorized(origin, raw !== null);

  const access = await claudeAccess(token.userId);
  if (access !== "allowed") {
    return Response.json(
      { error: access === "switchedOff" ? "Claude is switched off in SkillKlan Job" : "No access to SkillKlan Job" },
      { status: 403 },
    );
  }
  if (!takeCall(token.userId)) {
    return Response.json({ error: "Too many calls, try again in a minute" }, { status: 429, headers: { "Retry-After": "60" } });
  }

  const server = buildServer(token.userId, token.scopes);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

// Stateless: no stream to open (GET) and no session to end (DELETE).
function notAllowed(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;
