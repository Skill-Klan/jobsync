// @vitest-environment node
// Requirement — owner 2026-12-04 (asked «а документ видалити не можна?» — it could not):
//   · D160: a shared document (text or schema) is deleted by whoever created it —
//     the student their own, the mentor the ones they made for the student;
//     nobody deletes someone else's;
//   · D161: deleted, it is gone from everyone's list and opens for nobody — page,
//     stream, edits, comments — and those who have it open are dropped; for 30 days
//     its creator finds it in «Кошик» and may restore it, as it was; after 30 days
//     it is gone for good, with its comments;
//   · D162: a homework's document may be deleted only while it is «Є робота»
//     (never handed in); handed in, accepted or sent back — no. Deleted, the homework
//     is empty again, and the student may add a new one; restored — it is the
//     homework's again if the homework is still empty, otherwise a plain document;
//   · the «Документи» switch off refuses both (paired with on).
// Real SQLite, real actions and hub; the backend is a fake. Time is the system
// clock moved by Vitest (Date only).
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
  getViewerMentor: async (viewer: number) => ({ mentor: ctx.lists.has(viewer) ? { mentorId: viewer, name: "Ментор", direction: "QA" } : null }),
  getCabinetAccess: async () => ({ allowed: true, role: "student" }),
}));

import { createDocument, createOwnDocument, deleteDocument, restoreDocument } from "@/actions/document.actions";
import { startCommentThread } from "@/actions/document-comment.actions";
import { startHomeworkDocument } from "@/actions/plan-homework.actions";
import { loadDocumentsOverview, loadTrash, TRASH_DAYS } from "@/skillklan/documents/list";
import { openDocument } from "@/skillklan/documents/session";
import { canDeleteDocument } from "@/skillklan/documents/access";
import { assignPlan } from "@/skillklan/plans/assignPlan";
import { POST as UPDATE } from "@/app/api/documents/[id]/update/route";
import { toBase64 } from "@/skillklan/documents/protocol";
import type { DocumentHub, HubEvent } from "@/skillklan/documents/hub";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const ANNA = 1001;
const MENTOR = 1010;
const users: Record<number, string> = {};
const DAY = 24 * 60 * 60 * 1000;

const as = (cabinetId: number) => (ctx.session.value = { user: { id: users[cabinetId] } });
const setSwitch = (enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key: "documents" }, create: { key: "documents", enabled }, update: { enabled } });
const hub = () => (globalThis as { skillklanDocumentHub?: DocumentHub }).skillklanDocumentHub!;
const idOf = (r: unknown) => (r as { data: { id: string } }).data.id;
const ownTitles = async (viewer: number) => (await loadDocumentsOverview(viewer)).own.map((d) => d.title).sort();
const mentorSees = async () => {
  const o = await loadDocumentsOverview(MENTOR);
  return Array.isArray(o.students) ? o.students.flatMap((s) => s.documents.map((d) => d.title)).sort() : [];
};
const edit = (id: string, text: string) => {
  const doc = new Y.Doc();
  doc.getText("t").insert(0, text);
  const body = JSON.stringify({ client: 5, update: toBase64(Y.encodeStateAsUpdate(doc)) });
  return UPDATE(
    new Request(`https://jobs.skillklan.com.ua/api/documents/${id}/update`, {
      method: "POST",
      body,
      headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(body)), "sec-fetch-site": "same-origin" },
    }),
    { params: Promise.resolve({ id }) },
  );
};
async function homeworkId() {
  const plan = await prisma.plan.findFirstOrThrow({ where: { userId: users[ANNA] }, include: { items: true } });
  return plan.items.filter((i) => i.kind === "homework").sort((a, b) => a.position - b.position)[0].id;
}

beforeAll(async () => {
  for (const [id, name] of [
    [ANNA, "Анна"],
    [MENTOR, "Ментор"],
  ] as const) {
    users[id] = (await prisma.user.create({ data: { name, email: `t-${id}@users.invalid`, password: "-", cabinetUserId: id } })).id;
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
  await prisma.plan.deleteMany();
  await prisma.featureToggle.deleteMany();
  await setSwitch(true);
  await prisma.featureToggle.upsert({ where: { key: "plans" }, create: { key: "plans", enabled: true }, update: { enabled: true } });
  ctx.lists.set(MENTOR, [{ userId: ANNA, name: "Анна" }]);
  ctx.mentorsOf.set(ANNA, [{ mentorId: MENTOR, name: "Ментор", direction: "QA" }]);
});

afterAll(async () => {
  await hub()?.reset();
  await prisma.$disconnect();
});

describe("D160 — whoever created it deletes it", () => {
  it("the student deletes her own: gone from her list and the mentor's; it opens for nobody", async () => {
    as(ANNA);
    const id = idOf(await createOwnDocument("Мій BRD"));
    expect(await deleteDocument(id)).toEqual({ success: true });
    expect(await ownTitles(ANNA)).toEqual([]);
    expect(await mentorSees()).toEqual([]);
    expect(await openDocument(id, { fresh: true })).toMatchObject({ ok: false, status: 404 });
    as(MENTOR);
    expect(await openDocument(id, { fresh: true })).toMatchObject({ ok: false, status: 404 });
  });

  it("the mentor deletes the one he made for her; neither deletes the other's", async () => {
    as(MENTOR);
    const his = idOf(await createDocument(ANNA, "Від ментора"));
    as(ANNA);
    const hers = idOf(await createOwnDocument("Від Анни"));
    // the reason is said: only its creator deletes it
    expect(await deleteDocument(his)).toEqual({ success: false, message: "trash.errors.notCreator" });
    as(MENTOR);
    expect(await deleteDocument(hers)).toEqual({ success: false, message: "trash.errors.notCreator" });
    expect(await ownTitles(ANNA)).toEqual(["Від Анни", "Від ментора"]);
    expect(await deleteDocument(his)).toEqual({ success: true });
    expect(await ownTitles(ANNA)).toEqual(["Від Анни"]);
  });

  it("a schema too", async () => {
    as(ANNA);
    const id = idOf(await createOwnDocument("Процес", "bpmn"));
    expect(await deleteDocument(id)).toEqual({ success: true });
    expect(await ownTitles(ANNA)).toEqual([]);
  });

  it("no edits and no comments on a deleted document; those who had it open are dropped at once", async () => {
    as(ANNA);
    const id = idOf(await createOwnDocument("Відкритий"));
    const seen: HubEvent[] = [];
    await hub().subscribe(id, { key: "u:9", clientId: 9, name: "Ментор" }, (e) => seen.push(e));
    expect((await edit(id, "до")).status).toBe(204);
    await deleteDocument(id);
    expect(seen.some((e) => e.type === "gone")).toBe(true);
    expect((await edit(id, "після")).status).toBe(404);
    expect(await startCommentThread(id, crypto.randomUUID(), "Є?", "текст")).toMatchObject({ success: false });
  });
});

describe("D161 — «Кошик» for 30 days", () => {
  it("the creator finds it in the trash and restores it as it was — text and all; nobody else sees it there", async () => {
    as(ANNA);
    const id = idOf(await createOwnDocument("Вимоги"));
    await edit(id, "Текст вимог");
    await hub().flush();
    await deleteDocument(id);
    expect((await loadTrash(ANNA)).map((d) => d.title)).toEqual(["Вимоги"]);
    expect(await loadTrash(MENTOR)).toEqual([]);
    as(MENTOR);
    expect(await restoreDocument(id)).toMatchObject({ success: false });
    as(ANNA);
    expect(await restoreDocument(id)).toEqual({ success: true });
    expect(await loadTrash(ANNA)).toEqual([]);
    expect(await ownTitles(ANNA)).toEqual(["Вимоги"]);
    expect(await mentorSees()).toEqual(["Вимоги"]);
    const row = await prisma.sharedDocument.findUniqueOrThrow({ where: { id } });
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(row.state!));
    expect(doc.getText("t").toString()).toBe("Текст вимог");
  });

  it("day 29 — still there; after 30 days — gone for good, with its comments, and nothing to restore", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00Z"));
    as(MENTOR);
    const id = idOf(await createDocument(ANNA, "Старий"));
    await startCommentThread(id, crypto.randomUUID(), "Коментар", "фрагмент");
    await deleteDocument(id);
    vi.setSystemTime(new Date(Date.now() + 29 * DAY));
    await loadDocumentsOverview(MENTOR);
    expect((await loadTrash(MENTOR)).map((d) => d.title)).toEqual(["Старий"]);
    vi.setSystemTime(new Date(Date.now() + DAY + 1000));
    await loadDocumentsOverview(MENTOR);
    expect(await prisma.sharedDocument.count({ where: { id } })).toBe(0);
    expect(await prisma.sharedDocumentComment.count({ where: { documentId: id } })).toBe(0);
    expect(await restoreDocument(id)).toMatchObject({ success: false });
    expect(TRASH_DAYS).toBe(30);
  });

  it("only what is in the trash is cleared: a live document of any age stays", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00Z"));
    as(ANNA);
    const live = idOf(await createOwnDocument("Живий"));
    vi.setSystemTime(new Date(Date.now() + 90 * DAY));
    await loadDocumentsOverview(ANNA);
    expect(await prisma.sharedDocument.count({ where: { id: live } })).toBe(1);
  });
});

describe("D162 — a homework's document", () => {
  it("«Є робота» — may be deleted: the homework is empty again and a new one can be added", async () => {
    await assignPlan(prisma, users[ANNA], "manual");
    const hw = await homeworkId();
    as(ANNA);
    const first = idOf(await startHomeworkDocument(hw));
    expect(await deleteDocument(first)).toEqual({ success: true });
    const second = idOf(await startHomeworkDocument(hw));
    expect(second).not.toBe(first);
    expect((await prisma.sharedDocument.findUniqueOrThrow({ where: { id: second } })).planItemId).toBe(hw);
  });

  it("handed in, accepted or sent back — may not be deleted", async () => {
    await assignPlan(prisma, users[ANNA], "manual");
    const hw = await homeworkId();
    as(ANNA);
    const id = idOf(await startHomeworkDocument(hw));
    for (const state of ["submitted", "accepted", "returned"]) {
      await prisma.planItemSubmission.deleteMany();
      await prisma.planItemSubmission.create({ data: { planItemId: hw, documentId: id, state, byCabinetId: ANNA } });
      expect(await deleteDocument(id)).toMatchObject({ success: false });
    }
    expect(await ownTitles(ANNA)).toHaveLength(1);
  });

  it("restored — the homework's again if it is still empty; if a new one was added meanwhile — a plain document", async () => {
    await assignPlan(prisma, users[ANNA], "manual");
    const hw = await homeworkId();
    as(ANNA);
    const first = idOf(await startHomeworkDocument(hw));
    await deleteDocument(first);
    await restoreDocument(first);
    expect((await prisma.sharedDocument.findUniqueOrThrow({ where: { id: first } })).planItemId).toBe(hw);

    await deleteDocument(first);
    const second = idOf(await startHomeworkDocument(hw));
    expect(await restoreDocument(first)).toEqual({ success: true });
    expect((await prisma.sharedDocument.findUniqueOrThrow({ where: { id: first } })).planItemId).toBeNull();
    expect((await prisma.sharedDocument.findUniqueOrThrow({ where: { id: second } })).planItemId).toBe(hw);
  });
});

describe("who sees «Видалити» — the same rule as the action", () => {
  it("the creator — yes; the other participant — no; a handed-in homework document — no; a deleted one — no", async () => {
    await assignPlan(prisma, users[ANNA], "manual");
    const hw = await homeworkId();
    as(ANNA);
    const own = idOf(await createOwnDocument("Своє"));
    const homework = idOf(await startHomeworkDocument(hw));
    expect(await canDeleteDocument(own, ANNA)).toBe(true);
    expect(await canDeleteDocument(own, MENTOR)).toBe(false);
    expect(await canDeleteDocument(homework, ANNA)).toBe(true);
    await prisma.planItemSubmission.create({ data: { planItemId: hw, documentId: homework, state: "submitted", byCabinetId: ANNA } });
    expect(await canDeleteDocument(homework, ANNA)).toBe(false);
    await deleteDocument(own);
    expect(await canDeleteDocument(own, ANNA)).toBe(false);
  });
});

describe("the switch", () => {
  it("off → delete and restore refused; on → the same calls work", async () => {
    as(ANNA);
    const id = idOf(await createOwnDocument("Перемикач"));
    await setSwitch(false);
    expect(await deleteDocument(id)).toMatchObject({ success: false });
    await setSwitch(true);
    expect(await deleteDocument(id)).toEqual({ success: true });
    await setSwitch(false);
    expect(await restoreDocument(id)).toMatchObject({ success: false });
    await setSwitch(true);
    expect(await restoreDocument(id)).toEqual({ success: true });
  });
});
