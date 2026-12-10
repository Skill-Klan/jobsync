import "server-only";
import { createHash, randomBytes, randomUUID } from "crypto";
import prisma from "@/lib/db";

// The student's own Claude connects to SkillKlan Job over MCP (owner
// 2026-12-10, D188, D189). Job is its own OAuth 2.1 authorization server, as
// the MCP specification describes:
//   1. Claude reads /.well-known/oauth-protected-resource and
//      /.well-known/oauth-authorization-server;
//   2. registers itself at /api/oauth/register (dynamic client registration),
//      only with Claude's own callback addresses (see isAllowedRedirectUri);
//   3. sends the student to /oauth/authorize, where Job — signed in as usual,
//      from the cabinet — asks «Дозволити?»;
//   4. trades the one-time code for tokens at /api/oauth/token (PKCE S256);
//   5. calls /api/mcp with the access token, and refreshes it when it expires.
//
// Every token is stored as a hash only. A code and a refresh token are spent
// once; a spent one shown again means it leaked, so the whole connection's
// tokens go (OAuth 2.1 §4.3.1 and §6.1).
//
// Whether the student may still use Job is not decided here: the token
// endpoint and /api/mcp ask src/skillklan/claude/access.ts on every call.

export const CODE_TTL_MS = 10 * 60 * 1000;
export const ACCESS_TTL_MS = 60 * 60 * 1000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// A connection's "last used" is written at most this often, not per call.
const LAST_USED_STEP_MS = 60 * 1000;
// Registration is open to anyone (Claude registers itself, before the student
// is asked anything). Every «Add custom connector» in Claude is a new one, so
// the cap is per address — one script cannot lock every student out — with a
// ceiling for all, and a client nobody connected is deleted after a day.
export const REGISTRATIONS_PER_IP_HOUR = 20;
export const REGISTRATIONS_PER_HOUR = 2000;
const UNUSED_CLIENT_MS = 24 * 60 * 60 * 1000;

declare const globalThis: { skillklanClaudeRegistrations?: Map<string, number[]> } & typeof global;
const registrations = (globalThis.skillklanClaudeRegistrations ??= new Map());

function takeRegistration(ip: string, now: number): boolean {
  for (const [key, times] of registrations) {
    if (times.every((t: number) => now - t >= 3_600_000)) registrations.delete(key);
  }
  const recent = (registrations.get(ip) ?? []).filter((t: number) => now - t < 3_600_000);
  if (recent.length >= REGISTRATIONS_PER_IP_HOUR) return false;
  recent.push(now);
  registrations.set(ip, recent);
  return true;
}

export const SCOPE = "jobs";

// Claude's callbacks (claude.ai, the desktop and mobile apps all come back
// through these) and a loopback address of the person's own computer — Claude
// Code and other local clients (RFC 8252 §7.3, any port).
const CLAUDE_CALLBACKS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);

export function isAllowedRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500) return false;
  if (CLAUDE_CALLBACKS.has(value)) return true;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
    !url.username &&
    !url.password &&
    !url.hash
  );
}

// Where SkillKlan Job lives for the outside world: NEXTAUTH_URL, which the
// server already has (https://jobs.skillklan.com.ua). Without it nothing here
// can name its own addresses, so the endpoints refuse (fail closed).
export function publicOrigin(): string | null {
  const value = process.env.NEXTAUTH_URL;
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function mcpUrl(origin: string): string {
  return `${origin}/api/mcp`;
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: mcpUrl(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "SkillKlan Job",
  };
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    scopes_supported: [SCOPE],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
  };
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function newSecret(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

// --- Registration (RFC 7591) ---------------------------------------------

export type OAuthError = { error: string; error_description: string };

function oauthError(error: string, error_description: string): OAuthError {
  return { error, error_description };
}

export async function registerClient(
  body: unknown,
  ip = "unknown",
): Promise<
  | { ok: true; client: Record<string, unknown> }
  | { ok: false; status: number; body: OAuthError }
> {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const uris = input.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 5) {
    return { ok: false, status: 400, body: oauthError("invalid_redirect_uri", "redirect_uris: one to five addresses") };
  }
  if (!uris.every(isAllowedRedirectUri)) {
    return {
      ok: false,
      status: 400,
      body: oauthError("invalid_redirect_uri", "Only Claude's callback or a loopback address is accepted"),
    };
  }
  // Job keeps no client secrets: whatever method the client asked for, it is
  // registered as a public client with PKCE, and the answer says so
  // (RFC 7591 §3.2.1 — the client uses what the server returns).
  const name =
    typeof input.client_name === "string" && input.client_name.trim()
      ? input.client_name.trim().slice(0, 100)
      : "Claude";

  const now = Date.now();
  await prisma.claudeClient.deleteMany({
    where: { createdAt: { lt: new Date(now - UNUSED_CLIENT_MS) }, grants: { none: {} } },
  });
  const lastHour = await prisma.claudeClient.count({
    where: { createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
  });
  if (lastHour >= REGISTRATIONS_PER_HOUR || !takeRegistration(ip, now)) {
    return { ok: false, status: 429, body: oauthError("temporarily_unavailable", "Too many registrations, try later") };
  }

  const client = await prisma.claudeClient.create({
    data: { id: randomUUID(), name, redirectUris: JSON.stringify(uris) },
  });
  return {
    ok: true,
    client: {
      client_id: client.id,
      client_name: client.name,
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    },
  };
}

// --- Authorization request -------------------------------------------------

export type AuthorizeParams = {
  response_type?: string;
  client_id?: string;
  redirect_uri?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  state?: string;
  scope?: string;
  resource?: string;
};

export type ValidAuthorize = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
};

// Before Job knows the client and its callback, an error is shown on Job's
// own page: redirecting to an unchecked address would make Job an open
// redirect. After that, errors go back to the client, as OAuth says.
export type AuthorizeCheck =
  | { ok: true; request: ValidAuthorize }
  | { ok: false; show: "client" }
  | { ok: false; redirectTo: string };

const trimSlash = (value: string) => value.replace(/\/+$/, "");

export async function checkAuthorizeRequest(
  params: AuthorizeParams,
  origin: string,
): Promise<AuthorizeCheck> {
  const client = params.client_id
    ? await prisma.claudeClient.findUnique({ where: { id: params.client_id } })
    : null;
  if (!client) return { ok: false, show: "client" };
  const registered = JSON.parse(client.redirectUris) as string[];
  const redirectUri = params.redirect_uri;
  if (!redirectUri || !registered.includes(redirectUri)) return { ok: false, show: "client" };

  const back = (error: string, description: string) => {
    const url = new URL(redirectUri);
    url.searchParams.set("error", error);
    url.searchParams.set("error_description", description);
    if (params.state) url.searchParams.set("state", params.state);
    return { ok: false as const, redirectTo: url.toString() };
  };
  if (params.response_type !== "code") return back("unsupported_response_type", "response_type must be code");
  if (params.code_challenge_method !== "S256" || !params.code_challenge || !/^[A-Za-z0-9_-]{43}$/.test(params.code_challenge)) {
    return back("invalid_request", "PKCE with S256 is required");
  }
  // A scope Job does not know is ignored, not refused (RFC 6749 §3.3): the
  // connection gets what the student is shown and allows.
  if (params.resource && trimSlash(params.resource) !== mcpUrl(origin)) {
    return back("invalid_target", "Unknown resource");
  }
  return {
    ok: true,
    request: {
      clientId: client.id,
      clientName: client.name,
      redirectUri,
      codeChallenge: params.code_challenge,
      state: params.state ?? null,
    },
  };
}

// The student said «Дозволити»: one connection per student and client, and a
// code for this one sign-in.
export async function issueCode(userId: string, request: ValidAuthorize): Promise<string> {
  const grant = await prisma.claudeGrant.upsert({
    where: { userId_clientId: { userId, clientId: request.clientId } },
    create: { userId, clientId: request.clientId },
    update: {},
  });
  const code = newSecret("skjc");
  await prisma.claudeToken.create({
    data: {
      grantId: grant.id,
      kind: "code",
      hash: hashToken(code),
      codeChallenge: request.codeChallenge,
      redirectUri: request.redirectUri,
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    },
  });
  return code;
}

export function redirectWithCode(request: ValidAuthorize, code: string): string {
  const url = new URL(request.redirectUri);
  url.searchParams.set("code", code);
  if (request.state) url.searchParams.set("state", request.state);
  return url.toString();
}

export function redirectDenied(request: ValidAuthorize): string {
  const url = new URL(request.redirectUri);
  url.searchParams.set("error", "access_denied");
  if (request.state) url.searchParams.set("state", request.state);
  return url.toString();
}

// --- Token endpoint ----------------------------------------------------------

export type TokenPair = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

// A code or refresh token that passed every check, not spent yet: the token
// endpoint asks whether the student may still use Job first, so a switched-off
// `claude` or a slow cabinet does not burn the connection (D50 refuses; the
// same refresh token works again once the answer is yes).
export type Checked =
  | { ok: true; tokenId: string; grantId: string; userId: string; scope: string }
  | { ok: false; body: OAuthError };

const invalidGrant = (why: string) => ({ ok: false as const, body: oauthError("invalid_grant", why) });

// A spent code or refresh token presented again: someone else may hold it.
// The whole connection goes — the grant row, and with it (cascade) every
// token, including ones a concurrent request is issuing right now: those are
// inserted in a transaction that fails without the grant.
async function revokeConnection(grantId: string) {
  await prisma.claudeGrant.deleteMany({ where: { id: grantId } });
}

// Claude's own retry of a refresh whose answer it lost, or two of its calls
// refreshing at once: within this window a spent refresh token is refused
// without ending the connection.
export const REFRESH_RETRY_MS = 60 * 1000;

function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return createHash("sha256").update(verifier).digest("base64url") === challenge;
}

export async function checkCode(input: {
  code?: string;
  clientId?: string;
  redirectUri?: string;
  codeVerifier?: string;
}): Promise<Checked> {
  if (!input.code || !input.clientId || !input.codeVerifier) return invalidGrant("code, client_id and code_verifier are required");
  const token = await prisma.claudeToken.findUnique({
    where: { hash: hashToken(input.code) },
    include: { grant: true },
  });
  if (!token || token.kind !== "code" || token.grant.clientId !== input.clientId) return invalidGrant("Unknown code");
  if (token.usedAt) {
    await revokeConnection(token.grantId);
    return invalidGrant("Code already used");
  }
  if (token.expiresAt.getTime() <= Date.now()) return invalidGrant("Code expired");
  if (input.redirectUri !== token.redirectUri) return invalidGrant("redirect_uri does not match");
  if (!token.codeChallenge || !pkceMatches(input.codeVerifier, token.codeChallenge)) return invalidGrant("PKCE check failed");
  return { ok: true, tokenId: token.id, grantId: token.grantId, userId: token.grant.userId, scope: token.grant.scope };
}

export async function checkRefreshToken(input: {
  refreshToken?: string;
  clientId?: string;
}): Promise<Checked> {
  if (!input.refreshToken || !input.clientId) return invalidGrant("refresh_token and client_id are required");
  const token = await prisma.claudeToken.findUnique({
    where: { hash: hashToken(input.refreshToken) },
    include: { grant: true },
  });
  if (!token || token.kind !== "refresh" || token.grant.clientId !== input.clientId) return invalidGrant("Unknown refresh token");
  if (token.usedAt) {
    if (Date.now() - token.usedAt.getTime() > REFRESH_RETRY_MS) await revokeConnection(token.grantId);
    return invalidGrant("Refresh token already used");
  }
  if (token.expiresAt.getTime() <= Date.now()) return invalidGrant("Refresh token expired");
  return { ok: true, tokenId: token.id, grantId: token.grantId, userId: token.grant.userId, scope: token.grant.scope };
}

// Spends the checked code or refresh token and issues the new pair, together:
// exactly once even under two concurrent requests with the same value. The
// loser finds it spent and ends the connection — the winner's tokens with it.
// Null when it was spent or the connection is gone.
export async function redeem(checked: Extract<Checked, { ok: true }>): Promise<TokenPair | null> {
  const now = Date.now();
  const access = newSecret("skja");
  const refresh = newSecret("skjr");
  let spent = false;
  try {
    spent = await prisma.$transaction(async (tx) => {
      const { count } = await tx.claudeToken.updateMany({
        where: { id: checked.tokenId, usedAt: null },
        data: { usedAt: new Date(now) },
      });
      if (count !== 1) return false;
      // Expired rows are no use to anyone; spent refresh tokens stay until
      // they expire, to catch one shown again.
      await tx.claudeToken.deleteMany({ where: { grantId: checked.grantId, expiresAt: { lt: new Date(now) } } });
      await tx.claudeToken.createMany({
        data: [
          { grantId: checked.grantId, kind: "access", hash: hashToken(access), expiresAt: new Date(now + ACCESS_TTL_MS) },
          { grantId: checked.grantId, kind: "refresh", hash: hashToken(refresh), expiresAt: new Date(now + REFRESH_TTL_MS) },
        ],
      });
      return true;
    });
  } catch {
    // The connection was deleted meanwhile («Відʼєднати», or a revocation).
    return null;
  }
  if (!spent) {
    await revokeConnection(checked.grantId);
    return null;
  }
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: Math.floor(ACCESS_TTL_MS / 1000),
    refresh_token: refresh,
    scope: checked.scope,
  };
}

// --- The MCP endpoint --------------------------------------------------------

export async function resolveAccessToken(
  raw: string | null | undefined,
): Promise<{ userId: string; grantId: string; scopes: string[] } | null> {
  if (!raw) return null;
  const token = await prisma.claudeToken.findUnique({
    where: { hash: hashToken(raw) },
    include: { grant: { select: { userId: true, lastUsedAt: true, scope: true } } },
  });
  if (!token || token.kind !== "access" || token.expiresAt.getTime() <= Date.now()) return null;
  const last = token.grant.lastUsedAt?.getTime() ?? 0;
  if (Date.now() - last > LAST_USED_STEP_MS) {
    await prisma.claudeGrant.update({ where: { id: token.grantId }, data: { lastUsedAt: new Date() } });
  }
  return { userId: token.grant.userId, grantId: token.grantId, scopes: token.grant.scope.split(" ") };
}

export function bearerFrom(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

// --- Settings → Claude -------------------------------------------------------

export type ClaudeConnection = {
  id: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
};

export async function listConnections(userId: string): Promise<ClaudeConnection[]> {
  const grants = await prisma.claudeGrant.findMany({
    where: { userId },
    include: { client: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return grants.map((g) => ({
    id: g.id,
    name: g.client.name,
    createdAt: g.createdAt,
    lastUsedAt: g.lastUsedAt,
  }));
}

// The student's own «Відʼєднати»: the connection and all its tokens go.
export async function disconnect(userId: string, grantId: string): Promise<boolean> {
  const { count } = await prisma.claudeGrant.deleteMany({ where: { id: grantId, userId } });
  return count === 1;
}
