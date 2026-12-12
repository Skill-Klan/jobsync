// @vitest-environment node
// Requirement — the student's own Claude in SkillKlan Job over MCP, stage M1
// (owner 2026-12-10, D188, D189). Claude, not Job, pays for the model; Job
// gives Claude a narrow, revocable way to act for one student:
//   R1  Claude registers itself; only Claude's callback (or a loopback address
//       of the student's own computer) may receive a code.
//   R2  A request with an unknown client or an unregistered callback is shown
//       on Job's page, never redirected; PKCE (S256) is required.
//   R3  A code becomes tokens once, only with its verifier, for its client and
//       callback, within 10 minutes; a second use revokes the connection.
//   R4  A refresh token is spent once; reuse revokes the connection — except
//       Claude's own retry within a minute, which is refused without that.
//       Two exchanges of one code at once leave no working tokens.
//   R5  Nothing is issued and nothing runs while the `claude` switch is off or
//       the student has lost Job (excluded, or the cabinet does not answer —
//       fail closed, D50): every call asks, not only the first. A "no" does
//       not spend the refresh token: switched back on, the connection works.
//   R6  /api/mcp without a valid token answers 401 and says where to get one.
//   R7  M1 is the student's jobs: list, read, add, change status, add a note —
//       nothing deletes (D189).
//   R8  Only the student's own jobs: another person's job id is "not found".
//   R9  A status set by Claude is the same change as on the job page.
//   R10 «Відʼєднати» ends the connection: its tokens stop working.
//   R11 The database holds hashes, not tokens.
//   R12 Registration cannot be used to lock students out: a cap per address,
//       unused clients go after a day, nothing while the switch is off.
//   R13 With the shared catalog on, add_job does not go around it.
// Run on a real SQLite database built by the migrations, as in production.
import fs from "fs";
import os from "os";
import path from "path";
import { createHash, randomBytes } from "crypto";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";
import { JOB_STATUSES } from "@/lib/constants";

const h = vi.hoisted(() => ({
  db: null as unknown as import("@prisma/client").PrismaClient,
  off: new Set<string>(),
  access: new Map<number, boolean | "error">(),
  checks: 0,
}));

vi.mock("@/lib/db", () => ({
  default: new Proxy({}, { get: (_t, key) => (h.db as any)[key] }),
}));
vi.mock("@/skillklan/featureFlags", () => ({
  isFeatureOff: async (key: string) => h.off.has(key),
}));
vi.mock("@/skillklan/accessRecheck", () => ({
  recheckCabinetAccess: async (id: number) => {
    h.checks += 1;
    const answer = h.access.get(id);
    // The real recheck turns a failed backend call into "no" (fail closed).
    return { allowed: answer === true, role: "student", checkedAt: Date.now() };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { POST as register } from "@/app/api/oauth/register/route";
import { POST as token } from "@/app/api/oauth/token/route";
import { POST as mcp, GET as mcpGet } from "@/app/api/mcp/route";
import { GET as resourceMetadata } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as serverMetadata } from "@/app/.well-known/oauth-authorization-server/route";
import {
  checkAuthorizeRequest,
  disconnect,
  hashToken,
  issueCode,
  listConnections,
  type ValidAuthorize,
} from "@/skillklan/claude/oauth";
import { CALLS_PER_MINUTE } from "@/skillklan/claude/access";

const ROOT = path.resolve(__dirname, "..");
const ORIGIN = "https://jobs.example.test";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
let dir: string;
let db: PrismaClient;

beforeAll(async () => {
  process.env.NEXTAUTH_URL = ORIGIN;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-claude-"));
  const url = `file:${path.join(dir, "t.db")}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
  db = new PrismaClient({ datasources: { db: { url } } });
  h.db = db;
  // The migrations bring a few statuses; the seed brings the rest.
  for (const s of JOB_STATUSES) {
    await db.jobStatus.upsert({ where: { value: s.value }, create: { label: s.label, value: s.value }, update: {} });
  }
}, 120_000);

afterAll(async () => {
  await db?.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  (globalThis as any).skillklanClaudeRegistrations?.clear();
  h.off.clear();
  h.off.add("catalog"); // as at launch: the shared catalog is off
  h.access.clear();
  h.checks = 0;
  (globalThis as any).skillklanClaudeCalls?.clear();
});

let n = 0;
async function student(allowed: boolean | "error" = true) {
  n += 1;
  const user = await db.user.create({
    data: { name: `Студент ${n}`, email: `s${n}@test.invalid`, password: "x", cabinetUserId: 1000 + n },
  });
  h.access.set(1000 + n, allowed);
  return user;
}

const json = (body: unknown) =>
  new Request(`${ORIGIN}/api/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const form = (fields: Record<string, string>) =>
  new Request(`${ORIGIN}/api/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

async function registerClaude(redirect_uris = [CALLBACK]) {
  const res = await register(json({ client_name: "Claude", redirect_uris, token_endpoint_auth_method: "none" }));
  return { res, body: await res.json() };
}

// Register → the student allows → code → tokens, as Claude does it.
async function connect(userId: string) {
  const { body: client } = await registerClaude();
  const { verifier, challenge } = pkce();
  const check = await checkAuthorizeRequest(
    {
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: CALLBACK,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "st",
      resource: `${ORIGIN}/api/mcp`,
    },
    ORIGIN,
  );
  if (!check.ok) throw new Error("authorize request refused");
  const code = await issueCode(userId, check.request);
  const res = await token(
    form({ grant_type: "authorization_code", code, client_id: client.client_id, redirect_uri: CALLBACK, code_verifier: verifier }),
  );
  const tokens = await res.json();
  return { client, code, verifier, request: check.request, tokens, status: res.status };
}

let rpcId = 0;
function rpc(accessToken: string | null, method: string, params: Record<string, unknown> = {}) {
  rpcId += 1;
  return new Request(`${ORIGIN}/api/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId, method, params }),
  });
}

async function call(accessToken: string, name: string, args: Record<string, unknown>) {
  const res = await mcp(rpc(accessToken, "tools/call", { name, arguments: args }));
  expect(res.status).toBe(200);
  const body = await res.json();
  const result = body.result;
  const text = result.content[0].text as string;
  return { isError: result.isError === true, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

describe("discovery", () => {
  it("names the MCP resource, its authorization server and PKCE S256", async () => {
    const resource = await resourceMetadata().json();
    expect(resource).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN] });
    const server = await serverMetadata().json();
    expect(server).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/oauth/authorize`,
      token_endpoint: `${ORIGIN}/api/oauth/token`,
      registration_endpoint: `${ORIGIN}/api/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
  });
});

describe("R1 registration", () => {
  it.each([
    ["Claude", [CALLBACK]],
    ["Claude (claude.com)", ["https://claude.com/api/mcp/auth_callback"]],
    ["Claude Code on the student's computer", ["http://localhost:53682/callback"]],
    ["loopback by address", ["http://127.0.0.1:8080/cb"]],
  ])("accepts %s", async (_name, uris) => {
    const { res, body } = await registerClaude(uris);
    expect(res.status).toBe(201);
    expect(body.client_id).toEqual(expect.any(String));
    expect(body.redirect_uris).toEqual(uris);
  });

  it.each([
    ["someone else's site", ["https://evil.example/callback"]],
    ["a look-alike of Claude's", ["https://claude.ai.evil.example/api/mcp/auth_callback"]],
    ["Claude's host, another path", ["https://claude.ai/somewhere"]],
    ["https on localhost? no — loopback is plain http only", ["https://localhost/cb"]],
    ["a credential in a loopback address", ["http://user:pw@localhost/cb"]],
    ["no address at all", []],
    ["one good, one bad", [CALLBACK, "https://evil.example/cb"]],
  ])("refuses %s", async (_name, uris) => {
    const { res, body } = await registerClaude(uris);
    expect(res.status).toBe(400);
    expect(body.error).toBe("invalid_redirect_uri");
  });

  it("a client asking for a secret is registered as a public one, and told so (RFC 7591 §3.2.1)", async () => {
    const res = await register(json({ redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_post", scope: "claudeai" }));
    expect(res.status).toBe(201);
    expect((await res.json()).token_endpoint_auth_method).toBe("none");
  });
});

describe("R2 the authorization request", () => {
  it("an unknown client or an unregistered callback is shown on Job's page, not redirected", async () => {
    const { body: client } = await registerClaude();
    const { challenge } = pkce();
    const base = { response_type: "code", code_challenge: challenge, code_challenge_method: "S256" };
    expect(await checkAuthorizeRequest({ ...base, client_id: "nope", redirect_uri: CALLBACK }, ORIGIN)).toEqual({ ok: false, show: "client" });
    expect(
      await checkAuthorizeRequest({ ...base, client_id: client.client_id, redirect_uri: "https://evil.example/cb" }, ORIGIN),
    ).toEqual({ ok: false, show: "client" });
  });

  it("without PKCE S256 the client gets invalid_request back, with its state", async () => {
    const { body: client } = await registerClaude();
    const check = await checkAuthorizeRequest(
      { response_type: "code", client_id: client.client_id, redirect_uri: CALLBACK, code_challenge_method: "plain", code_challenge: "x", state: "abc" },
      ORIGIN,
    );
    expect(check.ok).toBe(false);
    const to = new URL((check as { redirectTo: string }).redirectTo);
    expect(to.origin + to.pathname).toBe(CALLBACK);
    expect(to.searchParams.get("error")).toBe("invalid_request");
    expect(to.searchParams.get("state")).toBe("abc");
  });

  it("a token for another resource is refused", async () => {
    const { body: client } = await registerClaude();
    const check = await checkAuthorizeRequest(
      { response_type: "code", client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: pkce().challenge, code_challenge_method: "S256", resource: "https://other.example/mcp" },
      ORIGIN,
    );
    expect(new URL((check as { redirectTo: string }).redirectTo).searchParams.get("error")).toBe("invalid_target");
  });
});

describe("R3 code → tokens", () => {
  it("the right verifier, client and callback get an access and a refresh token", async () => {
    const user = await student();
    const { tokens, status } = await connect(user.id);
    expect(status).toBe(200);
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "jobs" });
    expect(tokens.access_token).toEqual(expect.any(String));
    expect(tokens.refresh_token).toEqual(expect.any(String));
  });

  async function freshCode() {
    const user = await student();
    const { body: client } = await registerClaude();
    const { verifier, challenge } = pkce();
    const check = await checkAuthorizeRequest(
      { response_type: "code", client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256" },
      ORIGIN,
    );
    const code = await issueCode(user.id, (check as { request: ValidAuthorize }).request);
    return { user, client, verifier, code };
  }

  it.each([
    ["a wrong verifier", (c: any) => ({ code_verifier: pkce().verifier })],
    ["another client", (_c: any) => ({ client_id: "another" })],
    ["another callback", (_c: any) => ({ redirect_uri: "http://localhost:1/cb" })],
    ["no verifier", (_c: any) => ({ code_verifier: "" })],
  ])("%s gets invalid_grant", async (_name, change) => {
    const c = await freshCode();
    const res = await token(
      form({ grant_type: "authorization_code", code: c.code, client_id: c.client.client_id, redirect_uri: CALLBACK, code_verifier: c.verifier, ...change(c) }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("a code expires in 10 minutes", async () => {
    const c = await freshCode();
    await db.claudeToken.updateMany({ where: { hash: hashToken(c.code) }, data: { expiresAt: new Date(Date.now() - 1) } });
    const res = await token(form({ grant_type: "authorization_code", code: c.code, client_id: c.client.client_id, redirect_uri: CALLBACK, code_verifier: c.verifier }));
    expect(res.status).toBe(400);
  });

  it("a code is spent once; shown again, the tokens it gave stop working", async () => {
    const user = await student();
    const first = await connect(user.id);
    expect((await mcp(rpc(first.tokens.access_token, "tools/list"))).status).toBe(200);
    const again = await token(
      form({ grant_type: "authorization_code", code: first.code, client_id: first.client.client_id, redirect_uri: CALLBACK, code_verifier: first.verifier }),
    );
    expect(again.status).toBe(400);
    expect((await mcp(rpc(first.tokens.access_token, "tools/list"))).status).toBe(401);
  });
});

describe("R4 refresh", () => {
  const refreshWith = (refresh_token: string, client_id: string) =>
    token(form({ grant_type: "refresh_token", refresh_token, client_id }));

  it("rotates; the old one shown again later revokes the connection", async () => {
    const user = await student();
    const { client, tokens } = await connect(user.id);
    const res = await refreshWith(tokens.refresh_token, client.client_id);
    expect(res.status).toBe(200);
    const next = await res.json();
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect((await mcp(rpc(next.access_token, "tools/list"))).status).toBe(200);

    await db.claudeToken.updateMany({ where: { hash: hashToken(tokens.refresh_token) }, data: { usedAt: new Date(Date.now() - 2 * 60_000) } });
    expect((await refreshWith(tokens.refresh_token, client.client_id)).status).toBe(400);
    expect((await mcp(rpc(next.access_token, "tools/list"))).status).toBe(401);
    expect((await refreshWith(next.refresh_token, client.client_id)).status).toBe(400);
    expect(await listConnections(user.id)).toEqual([]);
  });

  it("Claude's own retry within a minute is refused, and the connection lives on", async () => {
    const user = await student();
    const { client, tokens } = await connect(user.id);
    const next = await (await refreshWith(tokens.refresh_token, client.client_id)).json();
    expect((await refreshWith(tokens.refresh_token, client.client_id)).status).toBe(400);
    expect((await mcp(rpc(next.access_token, "tools/list"))).status).toBe(200);
    expect((await refreshWith(next.refresh_token, client.client_id)).status).toBe(200);
  });

  it("two exchanges of one code at once leave no working tokens", async () => {
    const user = await student();
    const { body: client } = await registerClaude();
    const { verifier, challenge } = pkce();
    const check = await checkAuthorizeRequest(
      { response_type: "code", client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256" },
      ORIGIN,
    );
    const code = await issueCode(user.id, (check as { request: ValidAuthorize }).request);
    const exchange = () =>
      token(form({ grant_type: "authorization_code", code, client_id: client.client_id, redirect_uri: CALLBACK, code_verifier: verifier }));
    const answers = await Promise.all([exchange(), exchange()]);
    const issued = [];
    for (const res of answers) if (res.status === 200) issued.push(await res.json());
    expect(issued.length).toBeLessThanOrEqual(1);
    for (const pair of issued) expect((await mcp(rpc(pair.access_token, "tools/list"))).status).toBe(401);
  });

  it("a refresh token of another client is refused", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    const res = await token(form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: "someone-else" }));
    expect(res.status).toBe(400);
  });
});

describe("R5 the switch and the student's access, on every call", () => {
  it("switch off: no tokens and 403 from /api/mcp; switched back on, the same refresh token works", async () => {
    const user = await student();
    const { client, tokens } = await connect(user.id);
    const refresh = () => token(form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id }));
    h.off.add("claude");
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(403);
    expect((await refresh()).status).toBe(400);
    h.off.delete("claude");
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(200);
    expect((await refresh()).status).toBe(200);
  });

  it("the cabinet saying no for a while does not end the connection", async () => {
    const user = await student();
    const { client, tokens } = await connect(user.id);
    const refresh = () => token(form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id }));
    h.access.set(user.cabinetUserId!, "error");
    expect((await refresh()).status).toBe(400);
    h.access.set(user.cabinetUserId!, true);
    expect((await refresh()).status).toBe(200);
  });

  it("an excluded student's Claude is refused at once, though its token has not expired", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(200);
    h.access.set(user.cabinetUserId!, false);
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(403);
  });

  it("the cabinet not answering counts as no (fail closed)", async () => {
    const user = await student("error");
    const { body: client } = await registerClaude();
    const { verifier, challenge } = pkce();
    const check = await checkAuthorizeRequest(
      { response_type: "code", client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256" },
      ORIGIN,
    );
    const code = await issueCode(user.id, (check as { request: ValidAuthorize }).request);
    const res = await token(form({ grant_type: "authorization_code", code, client_id: client.client_id, redirect_uri: CALLBACK, code_verifier: verifier }));
    expect(res.status).toBe(400);
  });

  it("asks about access on every call, not once per connection", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    const before = h.checks;
    await mcp(rpc(tokens.access_token, "tools/list"));
    await mcp(rpc(tokens.access_token, "tools/list"));
    expect(h.checks - before).toBe(2);
  });

  it(`more than ${CALLS_PER_MINUTE} calls a minute get 429`, async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    for (let i = 0; i < CALLS_PER_MINUTE; i += 1) {
      expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(200);
    }
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(429);
  }, 60_000);
});

describe("R6 /api/mcp without a valid token", () => {
  it("no token: 401 that names the protected-resource metadata", async () => {
    const res = await mcp(rpc(null, "tools/list"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`,
    );
  });

  it("an unknown, an expired or a refresh token: 401 invalid_token", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    expect((await mcp(rpc("skja_made_up", "tools/list"))).headers.get("www-authenticate")).toMatch(/error="invalid_token"/);
    expect((await mcp(rpc(tokens.refresh_token, "tools/list"))).status).toBe(401);
    await db.claudeToken.updateMany({ where: { hash: hashToken(tokens.access_token) }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(401);
  });

  it("GET (a stream) is not offered", async () => {
    expect(mcpGet().status).toBe(405);
  });
});

describe("R7 what Claude can do in M1", () => {
  it("exactly the job tools, and none of them destructive", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    const res = await mcp(rpc(tokens.access_token, "tools/list"));
    const tools = (await res.json()).result.tools as { name: string; annotations?: { destructiveHint?: boolean; readOnlyHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["add_job", "add_job_note", "get_job", "list_jobs", "update_job_status"]);
    for (const t of tools) {
      expect(t.name).not.toMatch(/delete|remove/);
      if (!t.annotations?.readOnlyHint) expect(t.annotations?.destructiveHint).toBe(false);
    }
  });

  it("adds a job, finds it, reads it in full; the same posting is not added twice", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    const posting = {
      company: "Приклад",
      jobTitle: "QA-інженер",
      jobDescription: "Шукаємо QA-інженера: тест-кейси, Postman, SQL. Віддалено.",
      jobUrl: "https://jobs.dou.ua/companies/pryklad/vacancies/1/",
      source: "DOU",
    };
    const added = await call(tokens.access_token, "add_job", posting);
    expect(added.isError).toBe(false);
    const saved = await db.job.findFirstOrThrow({ where: { userId: user.id } });
    expect(saved.createdVia).toBe("claude");
    expect(added.text).toContain(saved.id);

    const twice = await call(tokens.access_token, "add_job", posting);
    expect(twice.text).toMatch(/Already saved/);
    expect(await db.job.count({ where: { userId: user.id } })).toBe(1);

    const list = await call(tokens.access_token, "list_jobs", { search: "QA" });
    expect(list.data.total).toBe(1);
    expect(list.data.jobs[0]).toMatchObject({ id: saved.id, title: "QA-інженер", company: "Приклад", status: "draft" });

    const read = await call(tokens.access_token, "get_job", { jobId: saved.id });
    expect(read.data.description).toContain("Postman");
    expect(read.data.source).toBe("DOU");
  });
});

describe("R8 only the student's own jobs", () => {
  it("another student's job is not found for reading, a status or a note, and not listed", async () => {
    const owner = await student();
    const other = await student();
    const ownerConn = await connect(owner.id);
    const otherConn = await connect(other.id);
    await call(ownerConn.tokens.access_token, "add_job", { company: "A", jobTitle: "B", jobDescription: "Опис вакансії, досить довгий." });
    const job = await db.job.findFirstOrThrow({ where: { userId: owner.id } });

    expect((await call(otherConn.tokens.access_token, "get_job", { jobId: job.id })).isError).toBe(true);
    expect((await call(otherConn.tokens.access_token, "update_job_status", { jobId: job.id, status: "applied" })).isError).toBe(true);
    expect((await call(otherConn.tokens.access_token, "add_job_note", { jobId: job.id, text: "чуже" })).isError).toBe(true);
    expect((await call(otherConn.tokens.access_token, "list_jobs", {})).data.total).toBe(0);

    const untouched = await db.job.findUniqueOrThrow({ where: { id: job.id }, include: { Status: true, Notes: true } });
    expect(untouched.Status.value).toBe("draft");
    expect(untouched.Notes).toHaveLength(0);
  });
});

describe("R9 status and notes, as on the job page", () => {
  it("applied: the job is marked applied with a date, and the stage history has the stage", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    await call(tokens.access_token, "add_job", { company: "C", jobTitle: "D", jobDescription: "Опис вакансії, досить довгий." });
    const job = await db.job.findFirstOrThrow({ where: { userId: user.id } });

    const changed = await call(tokens.access_token, "update_job_status", { jobId: job.id, status: "Applied" });
    expect(changed.isError).toBe(false);
    const after = await db.job.findUniqueOrThrow({ where: { id: job.id }, include: { Status: true, stages: true } });
    expect(after.Status.value).toBe("applied");
    expect(after.applied).toBe(true);
    expect(after.appliedDate).not.toBeNull();
    expect(after.stages.length).toBeGreaterThan(0);

    const note = await call(tokens.access_token, "add_job_note", { jobId: job.id, text: "Підготувати **SQL**" });
    expect(note.isError).toBe(false);
    const notes = await db.note.findMany({ where: { jobId: job.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0].content).toContain("<strong>SQL</strong>");
  });
});

describe("R10 «Відʼєднати»", () => {
  it("ends the connection — only the student's own — and its tokens stop working", async () => {
    const user = await student();
    const other = await student();
    const { tokens } = await connect(user.id);
    const [connection] = await listConnections(user.id);
    expect(connection.name).toBe("Claude");
    expect(await disconnect(other.id, connection.id)).toBe(false);
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(200);
    expect(await disconnect(user.id, connection.id)).toBe(true);
    expect((await mcp(rpc(tokens.access_token, "tools/list"))).status).toBe(401);
    expect(await listConnections(user.id)).toEqual([]);
  });
});

describe("R11 hashes only", () => {
  it("no token, code or refresh token is stored as it was issued", async () => {
    const user = await student();
    const { code, tokens } = await connect(user.id);
    const rows = await db.claudeToken.findMany();
    const stored = JSON.stringify(rows);
    for (const secret of [code, tokens.access_token, tokens.refresh_token]) {
      expect(stored).not.toContain(secret);
      expect(rows.some((r) => r.hash === hashToken(secret))).toBe(true);
    }
  });
});

describe("R12 registration", () => {
  const from = (ip: string) =>
    new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify({ redirect_uris: [CALLBACK] }),
    });

  it("one address gets a limited number an hour; another address is not affected", async () => {
    for (let i = 0; i < 20; i += 1) expect((await register(from("203.0.113.1"))).status).toBe(201);
    expect((await register(from("203.0.113.1"))).status).toBe(429);
    expect((await register(from("203.0.113.2"))).status).toBe(201);
  });

  it("a client nobody connected goes after a day; a connected one stays", async () => {
    const user = await student();
    const used = await connect(user.id);
    const { body: unused } = await registerClaude();
    const dayAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await db.claudeClient.updateMany({ where: { id: { in: [unused.client_id, used.client.client_id] } }, data: { createdAt: dayAgo } });
    await registerClaude();
    expect(await db.claudeClient.findUnique({ where: { id: unused.client_id } })).toBeNull();
    expect(await db.claudeClient.findUnique({ where: { id: used.client.client_id } })).not.toBeNull();
  });

  it("nothing is registered while the switch is off", async () => {
    h.off.add("claude");
    const before = await db.claudeClient.count();
    expect((await registerClaude()).res.status).toBe(503);
    expect(await db.claudeClient.count()).toBe(before);
  });
});

describe("R13 add_job and the shared catalog", () => {
  it("with the catalog on, add_job refuses and adds nothing — no company or title past the catalog", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    h.off.delete("catalog");
    const res = await call(tokens.access_token, "add_job", { company: "Новa", jobTitle: "QA", jobDescription: "Опис вакансії, досить довгий." });
    expect(res.isError).toBe(true);
    expect(await db.job.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.company.count({ where: { createdBy: user.id } })).toBe(0);
  });
});

describe("details", () => {
  it("a job URL must be http or https", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    const res = await call(tokens.access_token, "add_job", { company: "A", jobTitle: "B", jobDescription: "Опис вакансії, досить довгий.", jobUrl: "javascript:alert(1)" });
    expect(res.isError).toBe(true);
    expect(await db.job.count({ where: { userId: user.id } })).toBe(0);
  });

  it("search finds Cyrillic titles whatever the case of the first letter", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    await call(tokens.access_token, "add_job", { company: "Компанія", jobTitle: "Розробник тестів", jobDescription: "Опис вакансії, досить довгий." });
    expect((await call(tokens.access_token, "list_jobs", { search: "розробник" })).data.total).toBe(1);
    expect((await call(tokens.access_token, "list_jobs", { search: "компанія" })).data.total).toBe(1);
  });

  it("a connection without the jobs group sees no job tools", async () => {
    const user = await student();
    const { tokens } = await connect(user.id);
    await db.claudeGrant.updateMany({ where: { userId: user.id }, data: { scope: "" } });
    const res = await mcp(rpc(tokens.access_token, "tools/list"));
    const body = await res.json();
    expect(body.result?.tools ?? []).toEqual([]);
  });
});
