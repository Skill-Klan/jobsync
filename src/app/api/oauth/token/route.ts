import { claudeAccess } from "@/skillklan/claude/access";
import { checkCode, checkRefreshToken, redeem } from "@/skillklan/claude/oauth";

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
  const checked =
    grantType === "authorization_code"
      ? await checkCode({
          code: field("code"),
          clientId: field("client_id"),
          redirectUri: field("redirect_uri"),
          codeVerifier: field("code_verifier"),
        })
      : grantType === "refresh_token"
        ? await checkRefreshToken({ refreshToken: field("refresh_token"), clientId: field("client_id") })
        : null;
  if (!checked) return fail("unsupported_grant_type", "authorization_code or refresh_token");
  if (!checked.ok) return Response.json(checked.body, { status: 400, headers: NO_STORE });

  // Asked before the code or refresh token is spent: a "no" now leaves it
  // usable once the answer is yes again.
  const access = await claudeAccess(checked.userId);
  if (access !== "allowed") {
    return fail("invalid_grant", access === "switchedOff" ? "Claude is switched off in SkillKlan Job" : "No access to SkillKlan Job");
  }
  const tokens = await redeem(checked);
  if (!tokens) return fail("invalid_grant", "Already used");
  return Response.json(tokens, { headers: NO_STORE });
}
