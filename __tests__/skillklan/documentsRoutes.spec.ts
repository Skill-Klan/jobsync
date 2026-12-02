// @vitest-environment node
// Requirement — owner 2026-12-02 (D119–D126, «Усе в Job»: no change on
// Server2, so the live part is a stream and POSTs through the existing nginx
// and Cloudflare); rules §3.4 and §5.2:
//   · the stream answers only a participant, starts with the whole document,
//     passes through proxies at once (no buffering, no compression), keeps the
//     connection alive within Cloudflare's 100 s, and ends after STREAM_MAX_MS
//     so the access is checked again;
//   · an edit is taken only from a participant, only as JSON, only from this
//     site (app. and jobs. share cookies), only up to the size limit;
//   · a malformed edit or client id is refused; the switch off refuses both
//     routes (paired with on).
// Real route handlers, real SQLite and hub; the backend is a fake.
import * as Y from "yjs";
import { PrismaClient } from "@prisma/client";

const ctx = await vi.hoisted(async () => {
  const helpers = await import("../helpers/backupTestDb");
  const { url, dir } = helpers.makeTestDbUrl();
  helpers.pushSchema(url);
  return {
    url,
    dir,
    session: { value: null as null | { user: { id: string } } },
    lists: new Map<number, { userId: number; name: string }[]>(),
  };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { default: new PrismaClient({ datasources: { db: { url: ctx.url } } }) };
});
vi.mock("@/auth", () => ({ auth: async () => ctx.session.value }));
vi.mock("server-only", () => ({}));
vi.mock("@/skillklan/cabinetApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/skillklan/cabinetApi")>()),
  listMentorStudents: async (viewer: number, mentorId: number) => (viewer === mentorId ? ctx.lists.get(viewer) ?? [] : []),
  getViewerMentor: async () => ({ mentor: null }),
  getCabinetAccess: async () => ({ allowed: true, role: "student" }),
}));

import { GET } from "@/app/api/documents/[id]/stream/route";
import { POST } from "@/app/api/documents/[id]/update/route";
import { HEARTBEAT_MS, MAX_UPDATE_BYTES, STREAM_MAX_MS, base64Length, toBase64 } from "@/skillklan/documents/protocol";
import type { DocumentHub } from "@/skillklan/documents/hub";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const ANNA = 1001;
const BOHDAN = 1002;
const MENTOR = 1010;
const users: Record<number, string> = {};
let docId: string;

const as = (cabinetId: number | null) => {
  ctx.session.value = cabinetId === null ? null : { user: { id: users[cabinetId] } };
};
const setSwitch = (enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key: "documents" }, create: { key: "documents", enabled }, update: { enabled } });
const hub = () => (globalThis as { skillklanDocumentHub?: DocumentHub }).skillklanDocumentHub!;
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const BASE = "https://jobs.skillklan.com.ua";
const openStream = (id = docId, client = "123", headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
  GET(new Request(`${BASE}/api/documents/${id}/stream?client=${client}`, { headers }), params(id));

function post(body: unknown, headers: Record<string, string> = {}, id = docId) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return POST(
    new Request(`${BASE}/api/documents/${id}/update`, {
      method: "POST",
      body: text,
      headers: {
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(text)),
        "sec-fetch-site": "same-origin",
        ...headers,
      },
    }),
    params(id),
  );
}

function edit(text: string): string {
  const doc = new Y.Doc();
  doc.getText("t").insert(0, text);
  return toBase64(Y.encodeStateAsUpdate(doc));
}

// Read the stream until `until` shows up in what came so far.
async function readUntil(reader: ReadableStreamDefaultReader<Uint8Array>, until: string, seen = { text: "" }) {
  const decoder = new TextDecoder();
  while (!seen.text.includes(until)) {
    const { value, done } = await reader.read();
    if (done) break;
    seen.text += decoder.decode(value);
  }
  return seen.text;
}

function syncedText(chunk: string): string {
  const line = chunk.split("\n").find((l, i, all) => all[i - 1] === "event: sync" && l.startsWith("data: "))!;
  const { state } = JSON.parse(line.slice(6));
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Uint8Array.from(Buffer.from(state, "base64")));
  return doc.getText("t").toString();
}

beforeAll(async () => {
  for (const [id, name] of [
    [ANNA, "Анна"],
    [BOHDAN, "Богдан"],
    [MENTOR, "Ментор"],
  ] as const) {
    users[id] = (
      await prisma.user.create({ data: { name, email: `r-${id}@users.invalid`, password: "-", cabinetUserId: id } })
    ).id;
  }
});

beforeEach(async () => {
  vi.useRealTimers();
  const g = globalThis as unknown as Record<string, Map<unknown, unknown> | undefined>;
  g.skillklanSharedMentorLists?.clear();
  g.skillklanSharedAccessChecks?.clear();
  g.skillklanDocumentGrants?.clear();
  await hub()?.reset();
  await prisma.sharedDocument.deleteMany();
  await prisma.featureToggle.deleteMany();
  await setSwitch(true);
  ctx.lists.set(MENTOR, [{ userId: ANNA, name: "Анна" }]);
  docId = (
    await prisma.sharedDocument.create({
      data: { title: "Вимоги", studentCabinetId: ANNA, createdByCabinetId: MENTOR, mentors: { create: { mentorCabinetId: MENTOR } } },
    })
  ).id;
});

afterAll(async () => {
  await hub()?.reset();
  await prisma.$disconnect();
});

describe("the stream", () => {
  it("a participant gets it: unbuffered, uncompressed, the whole document first", async () => {
    as(MENTOR);
    // the student wrote something before the mentor opened it
    as(ANNA);
    expect((await post({ client: 7, update: edit("Глосарій") })).status).toBe(204);
    as(MENTOR);
    const res = await openStream();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(res.headers.get("cache-control")).toContain("no-transform");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    const reader = res.body!.getReader();
    const text = await readUntil(reader, "event: sync");
    expect(text).toContain("retry: ");
    expect(syncedText(text)).toBe("Глосарій");
    await reader.cancel();
  });

  it("not for someone else, not without a session, not cross-site, not without a client id", async () => {
    as(BOHDAN);
    expect((await openStream()).status).toBe(404);
    as(null);
    expect((await openStream()).status).toBe(401);
    as(ANNA);
    expect((await openStream(docId, "123", { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await openStream(docId, "abc")).status).toBe(400);
    expect((await openStream(docId, "0")).status).toBe(400);
    // paired: the same person, same-origin, a proper id — in
    const ok = await openStream();
    expect(ok.status).toBe(200);
    await ok.body!.cancel();
  });

  it("keeps the connection alive within Cloudflare's 100 s, and ends after STREAM_MAX_MS", async () => {
    expect(HEARTBEAT_MS).toBeLessThan(100 * 1000);
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    as(ANNA);
    const res = await openStream();
    const reader = res.body!.getReader();
    const seen = { text: "" };
    await readUntil(reader, "event: sync", seen);

    vi.advanceTimersByTime(HEARTBEAT_MS);
    await readUntil(reader, ": ping", seen);
    expect(seen.text).toContain(": ping");

    vi.advanceTimersByTime(STREAM_MAX_MS);
    let done = false;
    while (!done) ({ done } = await reader.read());
    expect(done).toBe(true);
  });

  it("the switch off → refused (paired with on)", async () => {
    as(ANNA);
    await setSwitch(false);
    expect((await openStream()).status).toBe(404);
    await setSwitch(true);
    const res = await openStream();
    expect(res.status).toBe(200);
    await res.body!.cancel();
  });
});

describe("an edit", () => {
  it("from a participant is taken (204) and is in the next sync", async () => {
    as(ANNA);
    expect((await post({ client: 5, update: edit("Вимоги до застосунку") })).status).toBe(204);
    as(MENTOR);
    const res = await openStream();
    const reader = res.body!.getReader();
    expect(syncedText(await readUntil(reader, "event: sync"))).toBe("Вимоги до застосунку");
    await reader.cancel();
  });

  it("not from someone else or without a session; not cross-site; JSON only", async () => {
    as(BOHDAN);
    expect((await post({ client: 5, update: edit("Чуже") })).status).toBe(404);
    as(null);
    expect((await post({ client: 5, update: edit("Анонім") })).status).toBe(401);
    as(ANNA);
    expect((await post({ client: 5, update: edit("З іншого сайту") }, { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await post({ client: 5, update: edit("Простий запит") }, { "content-type": "text/plain" })).status).toBe(415);
    // nothing of it reached the document
    as(MENTOR);
    const res = await openStream();
    const reader = res.body!.getReader();
    expect(syncedText(await readUntil(reader, "event: sync"))).toBe("");
    await reader.cancel();
  });

  it("too large → 413; malformed edit, base64 or client id → 400; nothing to apply → 400", async () => {
    as(ANNA);
    const oversized = "A".repeat(base64Length(MAX_UPDATE_BYTES) + 4096);
    expect((await post({ client: 5, update: oversized })).status).toBe(413);
    expect((await post({ client: 5, update: toBase64(new Uint8Array([1, 2, 3, 255, 255])) })).status).toBe(400);
    expect((await post({ client: 5, update: "не base64!" })).status).toBe(400);
    expect((await post({ client: -1, update: edit("x") })).status).toBe(400);
    expect((await post({ client: 5 })).status).toBe(400);
    expect((await post("{not json")).status).toBe(400);
    // paired: the same person with a proper edit
    expect((await post({ client: 5, update: edit("x") })).status).toBe(204);
  });

  it("the switch off → refused (paired with on)", async () => {
    as(ANNA);
    await setSwitch(false);
    expect((await post({ client: 5, update: edit("Вимкнено") })).status).toBe(404);
    await setSwitch(true);
    expect((await post({ client: 5, update: edit("Увімкнено") })).status).toBe(204);
  });
});
