import { claudeAccess } from "@/skillklan/claude/access";
import { issueTokens, spendCode, spendRefreshToken } from "@/skillklan/claude/oauth";

// The token endpoint for the student's Claude: a one-time code (with PKCE) or
// a refresh token in, a new access and refresh token out
// (src/skillklan/claude/oauth.ts). Before anything is issued the student must
// still have Job, and the `claude` switch must be on — an excluded student's
// Claude cannot keep itself alive by refreshing.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };

function fail(error: string, error_description: string, status = 400): Response {
  return Response.json({ error, error_description }, { status, headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  let form: URLSearchParams;
  try {
    form = new URLSearchParams(await request.text());
  } catch {
    return fail("invalid_request", "Form body expected");
  }
  const field = (name: string) => form.get(name) ?? undefined;

  const grantType = field("grant_type");
  const spent =
    grantType === "authorization_code"
      ? await spendCode({
          code: field("code"),
          clientId: field("client_id"),
          redirectUri: field("redirect_uri"),
          codeVerifier: field("code_verifier"),
        })
      : grantType === "refresh_token"
        ? await spendRefreshToken({ refreshToken: field("refresh_token"), clientId: field("client_id") })
        : null;
  if (!spent) return fail("unsupported_grant_type", "authorization_code or refresh_token");
  if (!spent.ok) return Response.json(spent.body, { status: 400, headers: NO_STORE });

  const access = await claudeAccess(spent.userId);
  if (access !== "allowed") {
    return fail("invalid_grant", access === "switchedOff" ? "Claude is switched off in SkillKlan Job" : "No access to SkillKlan Job");
  }
  return Response.json(await issueTokens(spent.grantId), { headers: NO_STORE });
}
