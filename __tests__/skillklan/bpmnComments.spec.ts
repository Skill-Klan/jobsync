// @vitest-environment node
// Requirement — owner 2026-12-04, D163–D166 (comments on a BPMN schema's elements;
// D155 had put them off):
//   · D163: the mentor and the student both start a thread on an element of the
//     schema — it is the element's (its id), with the element's name for context;
//     a schema's thread is always an element's; a text's never is; a malformed
//     element id is refused, nothing saved;
//   · D166: as on a text — both reply (D135), only a mentor marks «Виправлено» (D136),
//     nobody in the document deletes (D140);
//   · the list says which element each thread is about.
// Real SQLite, real actions; the backend is a fake.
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
vi.mock("@/i18n/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/skillklan/cabinetApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/skillklan/cabinetApi")>()),
  listMentorStudents: async (viewer: number, mentorId: number) => (viewer === mentorId ? ctx.lists.get(viewer) ?? [] : []),
  getViewerMentor: async () => ({ mentor: null }),
  getCabinetAccess: async () => ({ allowed: true, role: "student" }),
}));

import {
  listDocumentComments,
  replyToComment,
  setCommentResolved,
  startCommentThread,
} from "@/actions/document-comment.actions";
import type { DocumentHub } from "@/skillklan/documents/hub";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const ANNA = 1001; // the student whose document it is
const BOHDAN = 1002; // another student, not in the document
const MENTOR = 1010; // Anna's mentor, in the document
const users: Record<number, string> = {};
let docId: string;
let textId: string;

const as = (cabinetId: number | null) => {
  ctx.session.value = cabinetId === null ? null : { user: { id: users[cabinetId] } };
};
const setSwitch = (enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key: "documents" }, create: { key: "documents", enabled }, update: { enabled } });
const hub = () => (globalThis as { skillklanDocumentHub?: DocumentHub }).skillklanDocumentHub;
const uuid = () => crypto.randomUUID();

async function threads(viewer = MENTOR) {
  as(viewer);
  const res = await listDocumentComments(docId);
  if (!res.success) throw new Error(`list refused: ${res.message}`);
  return res.data;
}

async function startAs(viewer: number, element: unknown = "Activity_1", body = "Який тут шлюз?", id = uuid()) {
  as(viewer);
  const res = await startCommentThread(docId, id, body, "Перевірити замовлення", element);
  return { res, id };
}

beforeAll(async () => {
  for (const [id, name] of [
    [ANNA, "Анна"],
    [BOHDAN, "Богдан"],
    [MENTOR, "Ментор"],
  ] as const) {
    users[id] = (
      await prisma.user.create({ data: { name, email: `c-${id}@users.invalid`, password: "-", cabinetUserId: id } })
    ).id;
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
  ctx.lists.set(MENTOR, [{ userId: ANNA, name: "Анна" }]);
  docId = (
    await prisma.sharedDocument.create({
      data: { title: "Процес", kind: "bpmn", studentCabinetId: ANNA, createdByCabinetId: MENTOR, mentors: { create: { mentorCabinetId: MENTOR } } },
    })
  ).id;
  textId = (
    await prisma.sharedDocument.create({
      data: { title: "Вимоги", studentCabinetId: ANNA, createdByCabinetId: MENTOR, mentors: { create: { mentorCabinetId: MENTOR } } },
    })
  ).id;
});

afterAll(async () => {
  await hub()?.reset();
  await prisma.$disconnect();
});

describe("D163 — both start a thread on an element", () => {
  it("the student starts one on an element; it is that element's, with its name", async () => {
    const { res, id } = await startAs(ANNA, "Gateway_0x1");
    expect(res).toEqual({ success: true });
    const [thread] = await threads();
    expect(thread).toMatchObject({ id, elementId: "Gateway_0x1", quote: "Перевірити замовлення", authorName: "Анна", resolved: false });
  });

  it("the mentor starts one too", async () => {
    const { res } = await startAs(MENTOR, "Event_start");
    expect(res).toEqual({ success: true });
    expect((await threads()).map((th) => th.elementId)).toEqual(["Event_start"]);
  });

  it("on a schema a thread is always an element's: without one — refused, nothing saved", async () => {
    as(ANNA);
    expect(await startCommentThread(docId, uuid(), "Без елемента", "Процес")).toMatchObject({ success: false });
    for (const element of [null, ""]) {
      expect((await startAs(ANNA, element)).res).toMatchObject({ success: false });
    }
    expect(await prisma.sharedDocumentComment.count()).toBe(0);
  });

  it("an element id that is not one — refused (paired: a real BPMN id — taken, above)", async () => {
    for (const element of ["<script>", "1abc", "a".repeat(101), "Task 1", 42]) {
      expect((await startAs(ANNA, element)).res).toMatchObject({ success: false });
    }
    expect(await prisma.sharedDocumentComment.count()).toBe(0);
  });

  it("a text's thread is never an element's: an element id on a text — refused; without — taken", async () => {
    as(ANNA);
    expect(await startCommentThread(textId, uuid(), "Текст", "фрагмент", "Activity_1")).toMatchObject({ success: false });
    expect(await startCommentThread(textId, uuid(), "Текст", "фрагмент")).toEqual({ success: true });
  });
});

describe("D166 — the rest as on a text", () => {
  it("both reply; only the mentor marks «Виправлено»; the thread stays, resolved", async () => {
    const { id } = await startAs(ANNA);
    as(MENTOR);
    expect(await replyToComment(docId, id, "Це шлюз «так/ні»")).toEqual({ success: true });
    as(ANNA);
    expect(await replyToComment(docId, id, "Дякую")).toEqual({ success: true });
    expect(await setCommentResolved(docId, id, true)).toMatchObject({ success: false });
    as(MENTOR);
    expect(await setCommentResolved(docId, id, true)).toEqual({ success: true });
    const [thread] = await threads();
    expect(thread.resolved).toBe(true);
    expect(thread.replies.map((r) => r.body)).toEqual(["Це шлюз «так/ні»", "Дякую"]);
  });

  it("nobody in the document deletes: the actions offer no way to", async () => {
    const actions = await import("@/actions/document-comment.actions");
    expect(Object.keys(actions).filter((k) => /delete|remove/i.test(k))).toEqual([]);
  });
});
