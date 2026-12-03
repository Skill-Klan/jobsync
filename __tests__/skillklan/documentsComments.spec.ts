// @vitest-environment node
// Requirement — owner 2026-12-02, comments on a shared document (stage 2,
// docs/decisions.md D134–D137):
//   · D134 — a thread on a fragment is started by the mentor and by the student;
//   · D135 — both reply under a thread;
//   · D136 — only the mentor marks a thread «Виправлено» (and opens it again);
//     a resolved thread stays in the list of closed ones;
//   · D137 — each deletes only their own comments and replies, never another's.
// And what follows from the document's access (rules §5.2, D119–D126): a person
// who is not in the document, a signed-out one, and anyone while the
// «Документи» switch is off can do none of it; the author is the signed-in
// person, never something the browser sends.
// Real server actions, real SQLite; the backend is a fake; translations return
// the key, so a refusal names its reason.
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
  deleteComment,
  listDocumentComments,
  replyToComment,
  setCommentResolved,
  startCommentThread,
} from "@/actions/document-comment.actions";
import { COMMENT_MAX } from "@/skillklan/documents/comments";
import type { DocumentHub } from "@/skillklan/documents/hub";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const ANNA = 1001; // the student whose document it is
const BOHDAN = 1002; // another student, not in the document
const MENTOR = 1010; // Anna's mentor, in the document
const users: Record<number, string> = {};
let docId: string;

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

async function startAs(viewer: number, body = "Не зрозумів, що тут писати", id = uuid()) {
  as(viewer);
  const res = await startCommentThread(docId, id, body, "Глосарій термінів");
  return { res, id };
}

async function replyId(threadId: string, body: string) {
  const row = await prisma.sharedDocumentComment.findFirst({ where: { threadId, body }, select: { id: true } });
  return row!.id;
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
      data: { title: "Вимоги", studentCabinetId: ANNA, createdByCabinetId: MENTOR, mentors: { create: { mentorCabinetId: MENTOR } } },
    })
  ).id;
});

afterAll(async () => {
  await hub()?.reset();
  await prisma.$disconnect();
});

describe("D134 — who starts a thread", () => {
  it("the student starts one; the author is the signed-in student", async () => {
    const { res, id } = await startAs(ANNA);
    expect(res).toEqual({ success: true });
    const [t] = await threads(MENTOR);
    expect(t).toMatchObject({ id, authorName: "Анна", body: "Не зрозумів, що тут писати", quote: "Глосарій термінів", mine: false, resolved: false });
    expect((await threads(ANNA))[0].mine).toBe(true);
  });

  it("the mentor starts one too", async () => {
    const { res, id } = await startAs(MENTOR, "Тут бракує прикладу");
    expect(res).toEqual({ success: true });
    expect((await threads(ANNA)).map((t) => [t.id, t.authorName])).toEqual([[id, "Ментор"]]);
  });

  it("not someone outside the document, not signed out; nothing is saved", async () => {
    expect((await startAs(BOHDAN)).res).toEqual({ success: false, message: "errors.notFound" });
    as(null);
    expect(await startCommentThread(docId, uuid(), "Текст", null)).toEqual({ success: false, message: "errors.signedOut" });
    expect(await prisma.sharedDocumentComment.count()).toBe(0);
  });

  it("not while «Документи» is off (paired: on again — in)", async () => {
    await setSwitch(false);
    expect((await startAs(ANNA)).res).toEqual({ success: false, message: "errors.unavailable" });
    expect(await prisma.sharedDocumentComment.count()).toBe(0);
    await setSwitch(true);
    expect((await startAs(ANNA)).res).toEqual({ success: true });
  });

  it("an empty or too long text, or an id that is not a v4 UUID, is refused (paired: the longest allowed — in)", async () => {
    expect((await startAs(ANNA, "   ")).res).toEqual({ success: false, message: "comments.errors.invalidBody" });
    expect((await startAs(ANNA, "я".repeat(COMMENT_MAX + 1))).res).toEqual({ success: false, message: "comments.errors.invalidBody" });
    expect((await startAs(ANNA, "Текст", "not-a-uuid")).res).toEqual({ success: false, message: "errors.saveFailed" });
    expect(await prisma.sharedDocumentComment.count()).toBe(0);
    expect((await startAs(ANNA, "я".repeat(COMMENT_MAX))).res).toEqual({ success: true });
  });
});

describe("D135 — replies", () => {
  it("both the mentor and the student reply under a thread, in order", async () => {
    const { id } = await startAs(ANNA);
    as(MENTOR);
    expect(await replyToComment(docId, id, "Опиши, хто користувач")).toEqual({ success: true });
    as(ANNA);
    expect(await replyToComment(docId, id, "Дякую, дописала")).toEqual({ success: true });
    const [t] = await threads(ANNA);
    expect(t.replies.map((r) => [r.authorName, r.body, r.mine])).toEqual([
      ["Ментор", "Опиши, хто користувач", false],
      ["Анна", "Дякую, дописала", true],
    ]);
  });

  it("not someone outside the document; not to a reply or a thread of another document", async () => {
    const { id } = await startAs(ANNA);
    as(BOHDAN);
    expect(await replyToComment(docId, id, "Чужа відповідь")).toEqual({ success: false, message: "errors.notFound" });
    as(MENTOR);
    await replyToComment(docId, id, "Відповідь");
    const reply = await replyId(id, "Відповідь");
    expect(await replyToComment(docId, reply, "Відповідь на відповідь")).toEqual({ success: false, message: "comments.errors.notFound" });
    const other = (
      await prisma.sharedDocument.create({
        data: { title: "Інший", studentCabinetId: ANNA, createdByCabinetId: MENTOR, mentors: { create: { mentorCabinetId: MENTOR } } },
      })
    ).id;
    as(ANNA);
    expect(await replyToComment(other, id, "Не туди")).toEqual({ success: false, message: "comments.errors.notFound" });
    expect((await threads(MENTOR))[0].replies).toHaveLength(1);
  });
});

describe("D136 — «Виправлено» only by the mentor", () => {
  it("the mentor resolves a thread; it stays in the list as resolved; the mentor opens it again", async () => {
    const { id } = await startAs(MENTOR, "Тут бракує прикладу");
    as(MENTOR);
    expect(await setCommentResolved(docId, id, true)).toEqual({ success: true });
    expect((await threads(ANNA)).map((t) => [t.id, t.resolved])).toEqual([[id, true]]);
    as(MENTOR);
    expect(await setCommentResolved(docId, id, false)).toEqual({ success: true });
    expect((await threads(ANNA))[0].resolved).toBe(false);
  });

  it("the student cannot resolve, even their own thread, nor open a resolved one again", async () => {
    const { id } = await startAs(ANNA);
    as(ANNA);
    expect(await setCommentResolved(docId, id, true)).toEqual({ success: false, message: "comments.errors.mentorOnly" });
    expect((await threads(MENTOR))[0].resolved).toBe(false);
    as(MENTOR);
    await setCommentResolved(docId, id, true);
    as(ANNA);
    expect(await setCommentResolved(docId, id, false)).toEqual({ success: false, message: "comments.errors.mentorOnly" });
    expect((await threads(MENTOR))[0].resolved).toBe(true);
  });

  it("a mentor of another student is not let in", async () => {
    const { id } = await startAs(ANNA);
    ctx.lists.set(MENTOR, []); // no longer Anna's mentor
    as(MENTOR);
    expect(await setCommentResolved(docId, id, true)).toEqual({ success: false, message: "errors.notFound" });
    expect(await prisma.sharedDocumentComment.findUnique({ where: { id }, select: { resolvedAt: true } })).toEqual({ resolvedAt: null });
  });
});

describe("D137 — each deletes only their own", () => {
  it("the student deletes their own reply; the mentor deletes their own thread", async () => {
    const { id: annas } = await startAs(ANNA);
    as(ANNA);
    await replyToComment(docId, annas, "Моя відповідь");
    expect(await deleteComment(docId, await replyId(annas, "Моя відповідь"))).toEqual({ success: true });
    const { id: mentors } = await startAs(MENTOR, "Тут бракує прикладу");
    as(MENTOR);
    expect(await deleteComment(docId, mentors)).toEqual({ success: true });
    expect((await threads(ANNA)).map((t) => [t.id, t.replies.length])).toEqual([[annas, 0]]);
  });

  it("the student cannot delete the mentor's thread or reply, nor the mentor the student's", async () => {
    const { id: mentors } = await startAs(MENTOR, "Тут бракує прикладу");
    as(MENTOR);
    await replyToComment(docId, mentors, "Від ментора");
    const { id: annas } = await startAs(ANNA);
    as(ANNA);
    expect(await deleteComment(docId, mentors)).toEqual({ success: false, message: "comments.errors.notYours" });
    expect(await deleteComment(docId, await replyId(mentors, "Від ментора"))).toEqual({ success: false, message: "comments.errors.notYours" });
    as(MENTOR);
    expect(await deleteComment(docId, annas)).toEqual({ success: false, message: "comments.errors.notYours" });
    const left = await threads(ANNA);
    expect(left.map((t) => [t.id, t.deleted, t.replies.length])).toEqual([
      [mentors, false, 1],
      [annas, false, 0],
    ]);
  });

  it("deleting one's first comment keeps the others' replies; its own text is gone", async () => {
    const { id } = await startAs(ANNA, "Мій початковий текст");
    as(MENTOR);
    await replyToComment(docId, id, "Відповідь ментора");
    as(ANNA);
    expect(await deleteComment(docId, id)).toEqual({ success: true });
    const [t] = await threads(MENTOR);
    expect(t).toMatchObject({ id, deleted: true, body: "" });
    expect(t.replies.map((r) => r.body)).toEqual(["Відповідь ментора"]);
    expect(JSON.stringify(await threads(MENTOR))).not.toContain("Мій початковий текст");
  });

  it("someone outside the document deletes nothing", async () => {
    const { id } = await startAs(ANNA);
    as(BOHDAN);
    expect(await deleteComment(docId, id)).toEqual({ success: false, message: "errors.notFound" });
    expect(await prisma.sharedDocumentComment.count()).toBe(1);
  });
});

describe("reading the comments", () => {
  it("only the document's participants see them", async () => {
    await startAs(ANNA);
    as(BOHDAN);
    expect(await listDocumentComments(docId)).toEqual({ success: false, message: "errors.notFound" });
    as(null);
    expect(await listDocumentComments(docId)).toEqual({ success: false, message: "errors.signedOut" });
    expect(await threads(ANNA)).toHaveLength(1);
  });
});
