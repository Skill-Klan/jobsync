// @vitest-environment node
// Requirement — owner 2026-12-04, D154–D158 (and D122):
//   · D154: a BPMN schema is a kind of shared document: «Новий документ» starts a
//     «Текст» or a «Схема BPMN» — for the mentor's student and for the student
//     themself, under the same access as a text document (D120–D126); it is in
//     the same list, said to be a schema; an unknown kind is refused; no kind —
//     a text, as before;
//   · D122: in a schema only the pencil's holder edits — anyone else's edit is
//     refused and changes nothing, while a text document takes everyone's edit;
//   · the pencil (take, finish, ask, give) answers participants only, only from
//     this site, only for a schema; what it says is names, never whose tab;
//   · whoever opens the schema learns at once who holds the pencil, and the others
//     learn of each change;
//   · D155 (first release: no comments) → D163: a schema's comment is an element's;
//   · the switch off refuses the pencil too (paired with on).
// Real route handlers, real SQLite and hub; the backend is a fake.
import * as Y from "yjs";
import { PrismaClient } from "@prisma/client";

const ctx = await vi.hoisted(async () => {
  const helpers = await import("../helpers/backupTestDb");
  const { url } = helpers.makeTestDbUrl();
  helpers.pushSchema(url);
  return {
    url,
    session: { value: null as null | { user: { id: string } } },
    lists: new Map<number, { userId: number; name: string }[]>(),
    mentorsOf: new Map<number, { mentorId: number; name: string; direction: string }[]>(),
  };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { default: new PrismaClient({ datasources: { db: { url: ctx.url } } }) };
});
vi.mock("@/auth", () => ({ auth: async () => ctx.session.value }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/i18n/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/skillklan/cabinetApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/skillklan/cabinetApi")>()),
  listMentorStudents: async (viewer: number, mentorId: number) => (viewer === mentorId ? ctx.lists.get(viewer) ?? [] : []),
  listStudentMentors: async (_viewer: number, studentId: number) => ctx.mentorsOf.get(studentId) ?? [],
  getViewerMentor: async (viewer: number) => ({ mentor: ctx.lists.has(viewer) ? { mentorId: viewer, name: "Ментор", direction: "BA" } : null }),
  getCabinetAccess: async () => ({ allowed: true, role: "student" }),
}));

import { GET } from "@/app/api/documents/[id]/stream/route";
import { POST as UPDATE } from "@/app/api/documents/[id]/update/route";
import { POST as PENCIL } from "@/app/api/documents/[id]/pencil/route";
import { createDocument, createOwnDocument } from "@/actions/document.actions";
import { startCommentThread } from "@/actions/document-comment.actions";
import { loadDocumentsOverview } from "@/skillklan/documents/list";
import { toBase64 } from "@/skillklan/documents/protocol";
import type { DocumentHub } from "@/skillklan/documents/hub";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const ANNA = 1001; // the student
const BOHDAN = 1002; // someone else's student
const MENTOR = 1010; // Anna's mentor
const users: Record<number, string> = {};
let schema: string;
let text: string;

const as = (cabinetId: number | null) => {
  ctx.session.value = cabinetId === null ? null : { user: { id: users[cabinetId] } };
};
const setSwitch = (enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key: "documents" }, create: { key: "documents", enabled }, update: { enabled } });
const hub = () => (globalThis as { skillklanDocumentHub?: DocumentHub }).skillklanDocumentHub!;
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const BASE = "https://jobs.skillklan.com.ua";
const SAME = { "sec-fetch-site": "same-origin" };

function jsonPost(handler: typeof UPDATE, path: string, id: string, body: unknown, headers: Record<string, string> = SAME) {
  const text = JSON.stringify(body);
  return handler(
    new Request(`${BASE}/api/documents/${id}/${path}`, {
      method: "POST",
      body: text,
      headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)), ...headers },
    }),
    params(id),
  );
}
const pencil = (id: string, client: number, action: string, headers?: Record<string, string>) =>
  jsonPost(PENCIL, "pencil", id, { client, action }, headers);
const edit = (id: string, client: number, xml: string) => {
  const doc = new Y.Doc();
  doc.getText("bpmn").insert(0, xml);
  return jsonPost(UPDATE, "update", id, { client, update: toBase64(Y.encodeStateAsUpdate(doc)) });
};
const savedXml = async (id: string) => {
  await hub().flush();
  const row = await prisma.sharedDocument.findUniqueOrThrow({ where: { id }, select: { state: true } });
  const doc = new Y.Doc();
  if (row.state) Y.applyUpdate(doc, new Uint8Array(row.state));
  return doc.getText("bpmn").toString();
};

// Read the stream until `until` shows up.
async function readUntil(reader: ReadableStreamDefaultReader<Uint8Array>, until: string, seen = { text: "" }) {
  const decoder = new TextDecoder();
  while (!seen.text.includes(until)) {
    const { value, done } = await reader.read();
    if (done) break;
    seen.text += decoder.decode(value);
  }
  return seen.text;
}
const eventData = (all: string, event: string) =>
  all
    .split("\n\n")
    .filter((block) => block.startsWith(`event: ${event}\n`))
    .map((block) => JSON.parse(block.split("\n").find((l) => l.startsWith("data: "))!.slice(6)));

beforeAll(async () => {
  for (const [id, name] of [
    [ANNA, "Анна"],
    [BOHDAN, "Богдан"],
    [MENTOR, "Ментор"],
  ] as const) {
    users[id] = (await prisma.user.create({ data: { name, email: `b-${id}@users.invalid`, password: "-", cabinetUserId: id } })).id;
  }
});

beforeEach(async () => {
  const g = globalThis as unknown as Record<string, Map<unknown, unknown> | undefined>;
  g.skillklanSharedMentorLists?.clear();
  g.skillklanSharedAccessChecks?.clear();
  g.skillklanDocumentGrants?.clear();
  await hub()?.reset();
  await prisma.sharedDocument.deleteMany();
  await prisma.featureToggle.deleteMany();
  await setSwitch(true);
  ctx.lists.clear();
  ctx.lists.set(MENTOR, [{ userId: ANNA, name: "Анна" }]);
  ctx.mentorsOf.clear();
  ctx.mentorsOf.set(ANNA, [{ mentorId: MENTOR, name: "Ментор", direction: "BA" }]);
  const make = (title: string, kind?: string) =>
    prisma.sharedDocument.create({
      data: { title, studentCabinetId: ANNA, createdByCabinetId: MENTOR, mentors: { create: { mentorCabinetId: MENTOR } }, ...(kind ? { kind } : {}) },
    });
  schema = (await make("Процес замовлення", "bpmn")).id;
  text = (await make("Вимоги")).id;
});

afterAll(async () => {
  await hub()?.reset();
  await prisma.$disconnect();
});

describe("D154 — a schema is a kind of document", () => {
  it("the student starts their own schema; the mentor — one for their student; both attached as a text would be", async () => {
    as(ANNA);
    const own = await createOwnDocument("Мій процес", "bpmn");
    expect(own.success).toBe(true);
    as(MENTOR);
    const forAnna = await createDocument(ANNA, "Процес для Анни", "bpmn");
    expect(forAnna.success).toBe(true);
    const rows = await prisma.sharedDocument.findMany({
      where: { id: { in: [(own as { data: { id: string } }).data.id, (forAnna as { data: { id: string } }).data.id] } },
      select: { kind: true, studentCabinetId: true, mentors: { select: { mentorCabinetId: true } } },
    });
    expect(rows.map((r) => [r.kind, r.studentCabinetId, r.mentors.map((m) => m.mentorCabinetId)])).toEqual([
      ["bpmn", ANNA, [MENTOR]],
      ["bpmn", ANNA, [MENTOR]],
    ]);
  });

  it("no kind — a text, as before; an unknown kind is refused and nothing is made", async () => {
    as(ANNA);
    const plain = await createOwnDocument("Нотатки");
    expect((await prisma.sharedDocument.findUniqueOrThrow({ where: { id: (plain as { data: { id: string } }).data.id } })).kind).toBe("text");
    const before = await prisma.sharedDocument.count();
    expect(await createOwnDocument("Таблиця", "excel")).toMatchObject({ success: false });
    as(MENTOR);
    expect(await createDocument(ANNA, "Таблиця", "excel")).toMatchObject({ success: false });
    expect(await prisma.sharedDocument.count()).toBe(before);
  });

  it("the list says which is a schema", async () => {
    const overview = await loadDocumentsOverview(ANNA);
    expect(overview.own.map((d) => [d.title, d.kind]).sort()).toEqual([
      ["Вимоги", "text"],
      ["Процес замовлення", "bpmn"],
    ]);
  });
});

describe("D122 — in a schema only the pencil's holder edits", () => {
  it("without the pencil an edit is refused (409) and the schema stays; with it — taken (204)", async () => {
    as(ANNA);
    expect((await edit(schema, 11, "<no-pencil/>")).status).toBe(409);
    expect(await savedXml(schema)).toBe("");
    expect((await pencil(schema, 11, "take")).status).toBe(200);
    expect((await edit(schema, 11, "<anna/>")).status).toBe(204);
    expect(await savedXml(schema)).toBe("<anna/>");
  });

  it("the other participant cannot take a held pencil, nor edit; told who holds it — by name", async () => {
    as(ANNA);
    await pencil(schema, 11, "take");
    as(MENTOR);
    const refused = await pencil(schema, 22, "take");
    expect(refused.status).toBe(409);
    const body = await refused.json();
    expect(body).toEqual({ holder: "Анна", mine: false, request: null, requestMine: false });
    expect(JSON.stringify(body)).not.toContain(users[ANNA]);
    expect((await edit(schema, 22, "<mentor/>")).status).toBe(409);
  });

  it("D158: the mentor asks, Anna gives — then the mentor edits and Anna does not", async () => {
    as(ANNA);
    await pencil(schema, 11, "take");
    as(MENTOR);
    expect(await (await pencil(schema, 22, "request")).json()).toMatchObject({ holder: "Анна", request: "Ментор", requestMine: true });
    // the stream must be open for the one who asked to be handed it
    const stream = await GET(new Request(`${BASE}/api/documents/${schema}/stream?client=22`, { headers: SAME }), params(schema));
    const reader = stream.body!.getReader();
    await readUntil(reader, "event: sync");
    as(ANNA);
    expect(await (await pencil(schema, 11, "give")).json()).toMatchObject({ holder: "Ментор", mine: false });
    expect((await edit(schema, 11, "<anna/>")).status).toBe(409);
    as(MENTOR);
    expect((await edit(schema, 22, "<mentor/>")).status).toBe(204);
    await reader.cancel();
  });

  it("a text document takes everyone's edit, no pencil (paired with the schema above)", async () => {
    as(MENTOR);
    const doc = new Y.Doc();
    doc.getText("t").insert(0, "текст");
    expect((await jsonPost(UPDATE, "update", text, { client: 22, update: toBase64(Y.encodeStateAsUpdate(doc)) })).status).toBe(204);
  });
});

describe("the pencil route", () => {
  it("only participants, only this site, only for a schema, only known actions", async () => {
    as(BOHDAN);
    expect((await pencil(schema, 33, "take")).status).toBe(404);
    as(null);
    expect((await pencil(schema, 33, "take")).status).toBe(401);
    as(ANNA);
    expect((await pencil(schema, 11, "take", { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await pencil(text, 11, "take")).status).toBe(404);
    expect((await pencil(schema, 11, "steal")).status).toBe(400);
    expect((await pencil(schema, 0, "take")).status).toBe(400);
    // paired: all of it right — taken
    expect((await pencil(schema, 11, "take")).status).toBe(200);
  });

  it("the switch off → refused; on → the same call works", async () => {
    as(ANNA);
    await setSwitch(false);
    expect((await pencil(schema, 11, "take")).status).toBe(404);
    await setSwitch(true);
    expect((await pencil(schema, 11, "take")).status).toBe(200);
  });
});

describe("the stream tells who holds the pencil", () => {
  it("at once on opening, and on every change — by name", async () => {
    as(ANNA);
    await pencil(schema, 11, "take");
    as(MENTOR);
    const stream = await GET(new Request(`${BASE}/api/documents/${schema}/stream?client=22`, { headers: SAME }), params(schema));
    const reader = stream.body!.getReader();
    const seen = { text: "" };
    await readUntil(reader, "event: sync", seen);
    const [sync] = eventData(seen.text, "sync");
    expect(sync.pencil).toEqual({ holder: "Анна", mine: false, request: null, requestMine: false });

    as(ANNA);
    await pencil(schema, 11, "release");
    await readUntil(reader, "event: pencil", seen);
    expect(eventData(seen.text, "pencil").at(-1)).toEqual({ holder: null, mine: false, request: null, requestMine: false });
    expect(seen.text).not.toContain(users[ANNA]);
    await reader.cancel();
  });
});

describe("D155 → D163 — a comment on a schema is an element's", () => {
  it("without an element — refused; on an element — taken; on a text — as before (paired)", async () => {
    as(MENTOR);
    expect(await startCommentThread(schema, crypto.randomUUID(), "Тут шлюз", "Задача")).toMatchObject({ success: false });
    expect(await startCommentThread(schema, crypto.randomUUID(), "Тут шлюз", "Задача", "Activity_1")).toMatchObject({ success: true });
    expect(await startCommentThread(text, crypto.randomUUID(), "Тут уточнити", "Вимоги")).toMatchObject({ success: true });
  });
});
