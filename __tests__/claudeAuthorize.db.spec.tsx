// Requirement — the «Дозволити?» page of the student's own Claude (owner
// 2026-12-10, D189; the layout the owner approved: «Claude просить доступ до
// вашого Job», what it may do, that it deletes nothing, «Дозволити» and
// «Скасувати»):
//   A1 «Дозволити» by a signed-in student with Job sends Claude a code, with
//      Claude's state, to Claude's registered callback — and nowhere else;
//   A2 «Скасувати» sends access_denied and makes no connection;
//   A3 signed out, excluded, or a form changed in the browser: no code, back to
//      the page, which says what is wrong;
//   A4 the page tells the student, in Ukrainian, what Claude will be able to do.
// Run on a real SQLite database built by the migrations.
import fs from "fs";
import os from "os";
import path from "path";
import { createHash, randomBytes } from "crypto";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";
import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { MESSAGES } from "@/i18n/messages";

const h = vi.hoisted(() => ({
  db: null as unknown as import("@prisma/client").PrismaClient,
  off: new Set<string>(),
  allowed: true,
  session: null as null | { user: { id: string; name: string } },
}));

vi.mock("@/lib/db", () => ({
  default: new Proxy({}, { get: (_t, key) => (h.db as any)[key] }),
}));
vi.mock("@/skillklan/featureFlags", () => ({ isFeatureOff: async (key: string) => h.off.has(key) }));
vi.mock("@/skillklan/accessRecheck", () => ({
  recheckCabinetAccess: async () => ({ allowed: h.allowed, role: "student", checkedAt: Date.now() }),
}));
vi.mock("@/auth", () => ({ auth: async () => h.session }));
vi.mock("@/skillklan/cabinetLink", () => ({ cabinetLink: () => "https://app.example.test/job" }));
vi.mock("@/i18n/server", () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: "uk", messages: MESSAGES.uk, namespace: namespace as never }),
}));
class Redirect extends Error {
  constructor(public to: string) {
    super(`redirect ${to}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));

import AuthorizePage from "@/app/(auth)/oauth/authorize/page";
import { allowClaude, denyClaude } from "@/app/(auth)/oauth/authorize/actions";
import { hashToken, registerClient } from "@/skillklan/claude/oauth";

const ROOT = path.resolve(__dirname, "..");
const ORIGIN = "https://jobs.example.test";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
let dir: string;
let db: PrismaClient;

beforeAll(() => {
  process.env.NEXTAUTH_URL = ORIGIN;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-claude-authorize-"));
  const url = `file:${path.join(dir, "t.db")}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
  db = new PrismaClient({ datasources: { db: { url } } });
  h.db = db;
}, 120_000);

afterAll(async () => {
  await db?.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

let n = 0;
let userId: string;
let clientId: string;
let params: Record<string, string>;

beforeEach(async () => {
  n += 1;
  h.off.clear();
  h.allowed = true;
  const user = await db.user.create({
    data: { name: `Олена ${n}`, email: `o${n}@test.invalid`, password: "x", cabinetUserId: 2000 + n },
  });
  userId = user.id;
  h.session = { user: { id: user.id, name: user.name } };
  const reg = await registerClient({ client_name: "Claude", redirect_uris: [CALLBACK] });
  if (!reg.ok) throw new Error("registration refused");
  clientId = reg.client.client_id as string;
  const verifier = randomBytes(32).toString("base64url");
  params = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state: "claude-state",
    resource: `${ORIGIN}/api/mcp`,
  };
});

function formOf(fields: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
}

async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof Redirect) return error.to;
    throw error;
  }
  throw new Error("no redirect");
}

const codesOf = async () =>
  db.claudeToken.findMany({ where: { kind: "code", grant: { userId } } });

describe("A1 «Дозволити»", () => {
  it("sends a working code with Claude's state to Claude's callback", async () => {
    const to = new URL(await redirectOf(() => allowClaude(formOf(params))));
    expect(to.origin + to.pathname).toBe(CALLBACK);
    expect(to.searchParams.get("state")).toBe("claude-state");
    const code = to.searchParams.get("code")!;
    const [row] = await codesOf();
    expect(row.hash).toBe(hashToken(code));
    expect(row.redirectUri).toBe(CALLBACK);
  });
});

describe("A2 «Скасувати»", () => {
  it("sends access_denied and connects nothing", async () => {
    const to = new URL(await redirectOf(() => denyClaude(formOf(params))));
    expect(to.origin + to.pathname).toBe(CALLBACK);
    expect(to.searchParams.get("error")).toBe("access_denied");
    expect(to.searchParams.get("code")).toBeNull();
    expect(await db.claudeGrant.count({ where: { userId } })).toBe(0);
  });
});

describe("A3 no code without a student who has Job and an untouched request", () => {
  it.each([
    ["signed out", () => { h.session = null; }],
    ["excluded", () => { h.allowed = false; }],
    ["switch off", () => { h.off.add("claude"); }],
  ])("%s → back to the page", async (_name, arrange) => {
    arrange();
    const to = await redirectOf(() => allowClaude(formOf(params)));
    expect(to.startsWith("/oauth/authorize?")).toBe(true);
    expect(await codesOf()).toHaveLength(0);
  });

  it("a callback changed in the browser is not where the code goes", async () => {
    const to = await redirectOf(() => allowClaude(formOf({ ...params, redirect_uri: "https://evil.example/cb" })));
    expect(to.startsWith("/oauth/authorize?")).toBe(true);
    expect(await codesOf()).toHaveLength(0);
  });
});

describe("A4 the page", () => {
  const show = async (search: Record<string, string>) =>
    render(await AuthorizePage({ searchParams: Promise.resolve(search) }));

  it("asks in Ukrainian, names the student and what Claude may do, and that it deletes nothing", async () => {
    await show(params);
    expect(screen.getByRole("heading", { name: "Claude просить доступ до вашого Job" })).toBeInTheDocument();
    expect(screen.getByText(`Ви увійшли як Олена ${n}. Claude зможе від вашого імені:`)).toBeInTheDocument();
    expect(screen.getByText(/додавати вакансії, змінювати їхній статус/)).toBeInTheDocument();
    expect(screen.getByText(/Видаляти нічого не зможе/)).toBeInTheDocument();
    expect(screen.getByText(/вас поверне на claude\.ai/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Дозволити" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Скасувати" })).toBeInTheDocument();
  });

  it("signed out: the cabinet in a new tab, and «Продовжити» back to the same request", async () => {
    h.session = null;
    await show(params);
    expect(screen.getByRole("heading", { name: "Спершу увійдіть у SkillKlan Job" })).toBeInTheDocument();
    const cabinet = screen.getByRole("link", { name: "Відкрити кабінет" });
    expect(cabinet).toHaveAttribute("href", "https://app.example.test/job");
    expect(cabinet).toHaveAttribute("target", "_blank");
    const again = new URL(screen.getByRole("link", { name: "Продовжити" }).getAttribute("href")!, ORIGIN);
    expect(again.pathname).toBe("/oauth/authorize");
    expect(Object.fromEntries(again.searchParams)).toEqual(params);
    expect(screen.queryByRole("button", { name: "Дозволити" })).toBeNull();
  });

  it.each([
    ["an unknown client", () => ({ ...params, client_id: "nope" }), "Посилання на підключення неправильне"],
    ["switch off", () => { h.off.add("claude"); return params; }, "Підключення Claude зараз вимкнене"],
    ["an excluded student", () => { h.allowed = false; return params; }, "немає доступу до SkillKlan Job"],
  ])("%s: says so, offers no «Дозволити»", async (_name, arrange, text) => {
    await show(arrange());
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(screen.queryByRole("button", { name: "Дозволити" })).toBeNull();
  });
});
