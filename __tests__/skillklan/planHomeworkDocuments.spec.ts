// @vitest-environment node
// Requirement — owner 2026-12-03 (docs/decisions.md D141–D148): a student's
// homework in the study plan gets a shared document with the work, «Здати
// завдання», and tags the mentor sees.
//   · D141 — a document only under a homework (`homework`), not under a point,
//     a homework task or a topic; only in one's own plan;
//   · D142 — one document per homework (asking again gives the same one);
//   · D143 — after «Здати завдання» the mentor marks «Прийнято» or «На
//     доопрацювання»; after «На доопрацювання» the student hands it in again;
//   · D144/D145 — «Прийнято» ticks every task of that homework (and nothing else);
//     taking it back to «На доопрацювання» unticks them (agent's default, in the
//     refinement note);
//   · D146 — the student may still edit after handing in; the mentor sees
//     «змінено після здачі»;
//   · D147 — a student without a mentor starts the document but cannot hand it in;
//   · D148 — the admin and the QA moderator see the tag, not the document, and
//     do not review;
// and what holds for both parts: only the student's mentor of the backend's list,
// attached to the document, reviews; the «Документи» or «Навчальний план» switch
// off → nothing (paired with on); taking a plan back keeps the document; every
// hand-in and review is kept with who and when.
// Real server actions, real SQLite; the backend is a fake in the contract's
// shapes; translations return the key, so a refusal names its reason.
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
    // mentorId → their students, and which viewers may ask for that list
    lists: new Map<number, { userId: number; name: string }[]>(),
    askers: new Map<number, number[]>(),
    // studentId → their mentors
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
  listMentorStudents: async (viewer: number, mentorId: number) =>
    viewer === mentorId || (ctx.askers.get(mentorId) ?? []).includes(viewer) ? ctx.lists.get(mentorId) ?? [] : [],
  listStudentMentors: async (_viewer: number, studentId: number) => ctx.mentorsOf.get(studentId) ?? [],
  getViewerMentor: async () => ({ mentor: null }),
  getCabinetAccess: async () => ({ allowed: true, role: "student" }),
}));

import { getMyPlans, getStudentPlans, type PlanView } from "@/actions/plan.actions";
import { openHomeworkDocument, reviewHomework, startHomeworkDocument, submitHomework } from "@/actions/plan-homework.actions";
import { assignPlan } from "@/skillklan/plans/assignPlan";
import type { PlanItemView } from "@/skillklan/plans/tree";
import type { DocumentHub } from "@/skillklan/documents/hub";
import { documentHub } from "@/skillklan/documents/server";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const ANNA = 1001; // the student
const BOHDAN = 1002; // another student
const MENTOR = 1010; // Anna's mentor
const ADMIN = 9000; // the admin, picks a mentor in «Плани студентів»
const users: Record<number, string> = {};
const mine = { kind: "mentor", mentorId: MENTOR };

const as = (cabinetId: number | null) => {
  ctx.session.value = cabinetId === null ? null : { user: { id: users[cabinetId] } };
};
const setSwitch = (key: "plans" | "documents", enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });

// The first two homeworks of Anna's plan, a point and a topic — by kind, as the template has them.
async function annasRows() {
  const plan = await prisma.plan.findFirstOrThrow({ where: { userId: users[ANNA] }, include: { items: true } });
  const byKind = (kind: string) => plan.items.filter((i) => i.kind === kind).sort((a, b) => a.position - b.position);
  const homeworks = plan.items.filter((i) => i.kind === "homework");
  const tasksOf = (hw: string) => plan.items.filter((i) => i.parentId === hw && i.kind === "homework_task").map((i) => i.id);
  return {
    hw: homeworks[0].id,
    hw2: homeworks[1].id,
    tasksOf,
    point: byKind("item")[0].id,
    task: byKind("homework_task")[0].id,
    topic: byKind("topic")[0].id,
  };
}

function find(nodes: PlanItemView[], id: string): PlanItemView | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const inner = find(n.children, id);
    if (inner) return inner;
  }
  return null;
}
const node = (plans: PlanView[] | { modules: PlanItemView[] }[], id: string) => find(plans.flatMap((p) => p.modules), id)!;

async function myView(id: string) {
  as(ANNA);
  const res = await getMyPlans();
  if (!res.success) throw new Error(res.message);
  return node(res.data, id);
}
async function mentorView(id: string, viewer = MENTOR, entry = mine) {
  as(viewer);
  const res = await getStudentPlans(entry, ANNA);
  if (!res.success) throw new Error(res.message);
  return node(res.data.plans, id);
}
const done = async (ids: string[]) =>
  (await prisma.planItem.findMany({ where: { id: { in: ids } }, select: { done: true } })).map((r) => r.done);

beforeAll(async () => {
  for (const [id, name] of [
    [ANNA, "Анна"],
    [BOHDAN, "Богдан"],
    [MENTOR, "Ментор"],
    [ADMIN, "Адмін"],
  ] as const) {
    users[id] = (await prisma.user.create({ data: { name, email: `h-${id}@users.invalid`, password: "-", cabinetUserId: id } })).id;
  }
});

beforeEach(async () => {
  const g = globalThis as unknown as Record<string, Map<unknown, unknown> | undefined>;
  g.skillklanSharedMentorLists?.clear();
  g.skillklanSharedAccessChecks?.clear();
  g.skillklanDocumentGrants?.clear();
  await documentHub.reset();
  await prisma.sharedDocument.deleteMany();
  await prisma.plan.deleteMany();
  await prisma.featureToggle.deleteMany();
  await setSwitch("plans", true);
  await setSwitch("documents", true);
  ctx.lists.set(MENTOR, [{ userId: ANNA, name: "Анна" }]);
  ctx.askers.set(MENTOR, [ADMIN]);
  ctx.mentorsOf.set(ANNA, [{ mentorId: MENTOR, name: "Ментор", direction: "QA" }]);
  ctx.mentorsOf.set(BOHDAN, []);
  for (const id of [ANNA, BOHDAN]) {
    const r = await assignPlan(prisma, users[id], "manual");
    if (!r.ok) throw new Error(r.reason);
  }
});

afterAll(async () => {
  await documentHub.reset();
  await prisma.$disconnect();
});

describe("D141, D142 — a document under a homework of one's own plan", () => {
  it("the student starts one under a homework; it is the student's, attached to their mentor, named after the homework", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const res = await startHomeworkDocument(hw);
    expect(res.success).toBe(true);
    const id = (res as { data: { id: string } }).data.id;
    const doc = await prisma.sharedDocument.findUniqueOrThrow({ where: { id }, include: { mentors: true } });
    const item = await prisma.planItem.findUniqueOrThrow({ where: { id: hw } });
    expect(doc).toMatchObject({ studentCabinetId: ANNA, planItemId: hw });
    expect(doc.title).toContain(item.title);
    expect(doc.mentors.map((m) => m.mentorCabinetId)).toEqual([MENTOR]);
    expect((await myView(hw)).homework).toMatchObject({ state: "work", documentId: id, canSubmit: true });
  });

  it("not under a point, a homework task or a topic; nothing is created", async () => {
    const { point, task, topic } = await annasRows();
    as(ANNA);
    for (const id of [point, task, topic]) {
      expect(await startHomeworkDocument(id)).toEqual({ success: false, message: "homework.errors.notHomework" });
    }
    expect(await prisma.sharedDocument.count()).toBe(0);
  });

  it("not under a homework of someone else's plan", async () => {
    const { hw } = await annasRows();
    as(BOHDAN);
    expect(await startHomeworkDocument(hw)).toEqual({ success: false, message: "homework.errors.notHomework" });
    as(null);
    expect(await startHomeworkDocument(hw)).toEqual({ success: false, message: "errors.signedOut" });
    expect(await prisma.sharedDocument.count()).toBe(0);
  });

  it("one per homework: asking again gives the same document (paired: another homework gets its own)", async () => {
    const { hw, hw2 } = await annasRows();
    as(ANNA);
    const a = await startHomeworkDocument(hw);
    const b = await startHomeworkDocument(hw);
    expect(b).toEqual(a);
    expect(await prisma.sharedDocument.count({ where: { planItemId: hw } })).toBe(1);
    const c = await startHomeworkDocument(hw2);
    expect(c.success && (c as { data: { id: string } }).data.id).not.toBe((a as { data: { id: string } }).data.id);
  });

  it("a homework with no document shows no tag («none»)", async () => {
    const { hw } = await annasRows();
    expect((await myView(hw)).homework).toMatchObject({ state: "none", documentId: null });
    expect((await mentorView(hw)).homework).toMatchObject({ state: "none", documentId: null });
  });
});

describe("D143–D146 — handing in and the mentor's review", () => {
  it("«Здати завдання» → the mentor sees «На перевірці» and the document", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
    expect(await submitHomework(hw)).toEqual({ success: true });
    expect((await myView(hw)).homework).toMatchObject({ state: "submitted", canSubmit: false });
    const seen = (await mentorView(hw)).homework!;
    expect(seen).toMatchObject({ state: "submitted", documentId: data.id, canReview: true, changedAfterSubmit: false });
    expect(seen.submittedAt).not.toBeNull();
  });

  it("nothing to hand in without a document; not twice while it waits", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    expect(await submitHomework(hw)).toEqual({ success: false, message: "homework.errors.noDocument" });
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    expect(await submitHomework(hw)).toEqual({ success: false, message: "homework.errors.alreadySubmitted" });
  });

  it("«Прийнято» ticks every task of this homework, and only of this one (D144, D145)", async () => {
    const { hw, hw2, tasksOf } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: true });
    expect(await done(tasksOf(hw))).toEqual(tasksOf(hw).map(() => true));
    expect(await done(tasksOf(hw2))).toEqual(tasksOf(hw2).map(() => false));
    expect((await myView(hw)).homework).toMatchObject({ state: "accepted", canSubmit: false });
  });

  it("«На доопрацювання» → the student hands in again; the ticks stay as they were", async () => {
    const { hw, tasksOf } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "returned")).toEqual({ success: true });
    expect(await done(tasksOf(hw))).toEqual(tasksOf(hw).map(() => false));
    expect((await myView(hw)).homework).toMatchObject({ state: "returned", canSubmit: true });
    as(ANNA);
    expect(await submitHomework(hw)).toEqual({ success: true });
    expect((await mentorView(hw)).homework?.state).toBe("submitted");
  });

  it("«Прийнято» taken back to «На доопрацювання» unticks the tasks; an accepted one is not handed in again", async () => {
    const { hw, tasksOf } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    as(MENTOR);
    await reviewHomework(mine, ANNA, hw, "accepted");
    as(ANNA);
    expect(await submitHomework(hw)).toEqual({ success: false, message: "homework.errors.alreadyAccepted" });
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "returned")).toEqual({ success: true });
    expect(await done(tasksOf(hw))).toEqual(tasksOf(hw).map(() => false));
  });

  it("nothing to review before it is handed in; a decision must be one of the two", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: false, message: "homework.errors.notSubmitted" });
    as(ANNA);
    await submitHomework(hw);
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "maybe")).toEqual({ success: false, message: "errors.invalid" });
    expect((await mentorView(hw)).homework?.state).toBe("submitted");
  });

  // D146 — «змінено після здачі» means the WORK changed: its text, structure or
  // formatting. A comment is a mark in the same Y.Doc (CommentMark), so adding one,
  // or a mentor's «Виправлено», is not an edit of the work (found on production
  // 2026-12-03: a student's comment after hand-in lit the mark up).
  describe("D146 — «змінено після здачі» is an edit of the work, not a comment", () => {
    // The document as the editor keeps it: Collaboration's «default» fragment,
    // a paragraph with text; written to the row the way the hub saves it.
    async function written(docId: string, doc: Y.Doc) {
      await prisma.sharedDocument.update({ where: { id: docId }, data: { state: Buffer.from(Y.encodeStateAsUpdate(doc)) } });
    }
    function work(text: string) {
      const doc = new Y.Doc();
      const p = new Y.XmlElement("paragraph");
      const t = new Y.XmlText();
      t.insert(0, text);
      p.insert(0, [t]);
      doc.getXmlFragment("default").insert(0, [p]);
      return { doc, text: t };
    }
    async function handedIn(content: string) {
      const { hw } = await annasRows();
      as(ANNA);
      const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
      const w = work(content);
      await written(data.id, w.doc);
      expect(await submitHomework(hw)).toEqual({ success: true });
      return { hw, id: data.id, ...w };
    }

    it("nothing changed — no mark", async () => {
      const { hw } = await handedIn("Етапи SDLC: вимоги, проєктування");
      expect((await mentorView(hw)).homework?.changedAfterSubmit).toBe(false);
    });

    it("a comment added after hand-in is not an edit", async () => {
      const { hw, id, doc, text } = await handedIn("Етапи SDLC: вимоги, проєктування");
      // As the editor stores it: overlapping marks (CommentMark has `excludes: ""`)
      // get a key «comment--<hash>» from y-prosemirror — taken from a real document.
      text.format(0, 10, { "comment--h6Y6e4O5": { id: "11111111-1111-4111-8111-111111111111" } });
      text.format(5, 10, { "comment--Zq81xPaA": { id: "22222222-2222-4222-8222-222222222222" } });
      await written(id, doc);
      expect((await mentorView(hw)).homework?.changedAfterSubmit).toBe(false);
    });

    it("text added after hand-in is an edit (paired with the comment)", async () => {
      const { hw, id, doc, text } = await handedIn("Етапи SDLC: вимоги, проєктування");
      text.insert(text.length, ", розробка");
      await written(id, doc);
      expect((await mentorView(hw)).homework?.changedAfterSubmit).toBe(true);
    });

    it("formatting other than a comment (bold) is an edit", async () => {
      const { hw, id, doc, text } = await handedIn("Етапи SDLC: вимоги, проєктування");
      text.format(0, 10, { bold: {} });
      await written(id, doc);
      expect((await mentorView(hw)).homework?.changedAfterSubmit).toBe(true);
    });

    it("text typed just before «Здати», not yet saved by the hub, counts as handed in, not as an edit after", async () => {
      const { hw } = await annasRows();
      as(ANNA);
      const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
      // The student types; the hub has it in memory and saves it a second later.
      const typed = work("Відповідь, набрана за мить до здачі");
      const hub = (globalThis as { skillklanDocumentHub?: DocumentHub }).skillklanDocumentHub!;
      await hub.applyUpdate(data.id, { key: "s", clientId: 7, name: "Анна" }, Y.encodeStateAsUpdate(typed.doc));
      expect(await submitHomework(hw)).toEqual({ success: true });
      await hub.flush();
      expect((await mentorView(hw)).homework?.changedAfterSubmit).toBe(false);
    });
  });

  it("every hand-in and review is kept, with who and in order", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    as(MENTOR);
    await reviewHomework(mine, ANNA, hw, "returned");
    as(ANNA);
    await submitHomework(hw);
    as(MENTOR);
    await reviewHomework(mine, ANNA, hw, "accepted");
    const rows = await prisma.planItemSubmission.findMany({ where: { planItemId: hw }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.state, r.byCabinetId])).toEqual([
      ["submitted", ANNA],
      ["returned", MENTOR],
      ["submitted", ANNA],
      ["accepted", MENTOR],
    ]);
  });
});

describe("who may review", () => {
  it("not the student herself, not another student", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: false, message: "errors.notFound" });
    as(BOHDAN);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: false, message: "errors.notFound" });
    expect((await mentorView(hw)).homework?.state).toBe("submitted");
  });

  it("not a mentor who is no longer hers", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    ctx.lists.set(MENTOR, []);
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: false, message: "errors.notFound" });
  });

  it("D148: the admin sees the tag, not the document, and does not review", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    const seen = (await mentorView(hw, ADMIN)).homework!;
    expect(seen).toMatchObject({ state: "submitted", documentId: null, canReview: false });
    as(ADMIN);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: false, message: "homework.errors.notMentor" });
    // paired: Anna's own mentor in the same place does see it and may review
    expect(await mentorView(hw)).toMatchObject({ homework: { canReview: true } });
  });
});

describe("D147 — a student without a mentor", () => {
  it("starts the document (only she sees it) but cannot hand it in", async () => {
    ctx.mentorsOf.set(ANNA, []);
    const { hw } = await annasRows();
    as(ANNA);
    const res = await startHomeworkDocument(hw);
    expect(res.success).toBe(true);
    const doc = await prisma.sharedDocument.findFirstOrThrow({ where: { planItemId: hw }, include: { mentors: true } });
    expect(doc.mentors).toEqual([]);
    expect((await myView(hw)).homework).toMatchObject({ state: "work", canSubmit: false, hasMentor: false });
    expect(await submitHomework(hw)).toEqual({ success: false, message: "homework.errors.noMentor" });
    expect(await prisma.planItemSubmission.count()).toBe(0);
  });
});

describe("D149 — the document opens right in the plan", () => {
  // Owner 2026-12-03: «Відкрити документ» opens the editor under the homework,
  // without leaving the plan. What the editor needs is asked with the same
  // access as the document page: its student and an attached mentor who still
  // has that student; nobody else.
  it("the student gets what the editor needs: her own document, as the student", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
    const doc = await prisma.sharedDocument.findUniqueOrThrow({ where: { id: data.id } });
    expect(await openHomeworkDocument(data.id)).toEqual({
      success: true,
      data: { id: data.id, title: doc.title, userName: "Анна", role: "student", studentName: null },
    });
  });

  it("the attached mentor gets it as the mentor, with the student's name", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
    as(MENTOR);
    expect(await openHomeworkDocument(data.id)).toMatchObject({ success: true, data: { role: "mentor", studentName: "Анна", userName: "Ментор" } });
  });

  it("not the admin, not another student, not signed out; the «Документи» switch off — nothing (paired: on — the student gets it)", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
    as(ADMIN);
    expect(await openHomeworkDocument(data.id)).toEqual({ success: false, message: "errors.notFound" });
    as(BOHDAN);
    expect(await openHomeworkDocument(data.id)).toEqual({ success: false, message: "errors.notFound" });
    as(null);
    expect(await openHomeworkDocument(data.id)).toEqual({ success: false, message: "errors.signedOut" });
    await setSwitch("documents", false);
    as(ANNA);
    expect(await openHomeworkDocument(data.id)).toEqual({ success: false, message: "homework.errors.unavailable" });
    await setSwitch("documents", true);
    expect((await openHomeworkDocument(data.id)).success).toBe(true);
  });

  it("«Додати документ» gives back the homework's new tag, so the plan can open it in place", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const res = (await startHomeworkDocument(hw)) as { data: { id: string; homework: unknown } };
    expect(res.data.homework).toMatchObject({ state: "work", documentId: res.data.id, canSubmit: true, hasMentor: true });
    ctx.mentorsOf.set(ANNA, []);
    // the backend's answer is shared for 30 s — a new answer needs a fresh ask
    (globalThis as unknown as Record<string, Map<unknown, unknown> | undefined>).skillklanSharedMentorLists?.clear();
    const { hw2 } = await annasRows();
    const alone = (await startHomeworkDocument(hw2)) as { data: { homework: unknown } };
    expect(alone.data.homework).toMatchObject({ state: "work", canSubmit: false, hasMentor: false });
  });
});

describe("switches and taking a plan back", () => {
  it("«Документи» off → no starting, handing in or reviewing, and the plan shows no homework tags (paired: on — it works)", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    await startHomeworkDocument(hw);
    await submitHomework(hw);
    await setSwitch("documents", false);
    expect(await startHomeworkDocument(hw)).toEqual({ success: false, message: "homework.errors.unavailable" });
    expect(await submitHomework(hw)).toEqual({ success: false, message: "homework.errors.unavailable" });
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: false, message: "homework.errors.unavailable" });
    expect((await myView(hw)).homework ?? null).toBeNull();
    expect((await mentorView(hw)).homework ?? null).toBeNull();
    await setSwitch("documents", true);
    as(MENTOR);
    expect(await reviewHomework(mine, ANNA, hw, "accepted")).toEqual({ success: true });
  });

  it("«Навчальний план» off → nothing either", async () => {
    const { hw } = await annasRows();
    await setSwitch("plans", false);
    as(ANNA);
    expect(await startHomeworkDocument(hw)).toEqual({ success: false, message: "errors.unavailable" });
    expect(await submitHomework(hw)).toEqual({ success: false, message: "errors.unavailable" });
    expect(await prisma.sharedDocument.count()).toBe(0);
  });

  it("taking the plan back keeps the document; it just loses its homework", async () => {
    const { hw } = await annasRows();
    as(ANNA);
    const { data } = (await startHomeworkDocument(hw)) as { data: { id: string } };
    await submitHomework(hw);
    await prisma.plan.deleteMany({ where: { userId: users[ANNA] } });
    expect(await prisma.sharedDocument.findUnique({ where: { id: data.id }, select: { planItemId: true, studentCabinetId: true } })).toEqual({
      planItemId: null,
      studentCabinetId: ANNA,
    });
  });
});
