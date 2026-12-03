// @vitest-environment node
// Requirement — owner 2026-12-03, D150–D151:
//   · D150: in the mentor's «Навчальні плани» each student on the list shows how
//     many homeworks wait for review — a homework whose newest hand-in is
//     «submitted» (D143: the tag is the newest row; «accepted» / «returned» after
//     it do not wait any more);
//   · D151: the first student opened is the one with the most homeworks waiting,
//     so the list goes from most waiting to none; equal counts keep the
//     backend's order;
//   · a student who never signed in here waits for nothing (0);
//   · the «Документи» switch off — there is no homework part at all (D141–D148),
//     so nothing waits.
// Real SQLite with the current schema, real Prisma; the backend is a fake. The
// expected counts are worked out by hand from the rows each case writes.
import { PrismaClient } from "@prisma/client";

const ctx = await vi.hoisted(async () => {
  const helpers = await import("../helpers/backupTestDb");
  const { url } = helpers.makeTestDbUrl();
  helpers.pushSchema(url);
  return { url, session: { value: null as null | { user: { id: string } } }, students: vi.fn() };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { default: new PrismaClient({ datasources: { db: { url: ctx.url } } }) };
});
vi.mock("@/auth", () => ({ auth: async () => ctx.session.value }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/skillklan/cabinetApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/skillklan/cabinetApi")>()),
  listMentorStudents: ctx.students,
}));

import { getEntryStudents } from "@/actions/plan.actions";
import { assignPlan } from "@/skillklan/plans/assignPlan";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });
const MENTOR = 1010;
const entry = { kind: "mentor", mentorId: MENTOR };
const ANNA = 1001;
const BOHDAN = 1002;
const VIRA = 1003;
const NEVER = 1004; // on the backend's list, never signed in here
const users: Record<number, string> = {};

const setSwitch = (key: "plans" | "documents", enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });

// A homework document of `student` with these hand-in rows, oldest first.
async function homework(student: number, index: number, states: string[]) {
  const plan = await prisma.plan.findFirstOrThrow({ where: { userId: users[student] }, include: { items: true } });
  const hw = plan.items.filter((i) => i.kind === "homework").sort((a, b) => a.position - b.position)[index];
  const doc = await prisma.sharedDocument.create({
    data: { title: "ДЗ", studentCabinetId: student, createdByCabinetId: student, planItemId: hw.id },
  });
  let at = Date.UTC(2026, 11, 1);
  for (const state of states) {
    await prisma.planItemSubmission.create({
      data: { planItemId: hw.id, documentId: doc.id, state, byCabinetId: state === "submitted" ? student : MENTOR, createdAt: new Date((at += 60_000)) },
    });
  }
}

const pendingOf = async () => {
  (globalThis as { skillklanSharedMentorLists?: Map<string, unknown> }).skillklanSharedMentorLists?.clear();
  const result = await getEntryStudents(entry);
  if (!result.success) throw new Error(result.message);
  return result.data.students.map((s) => [s.userId, s.pending]);
};

beforeAll(async () => {
  for (const [id, name] of [[MENTOR, "Ментор"], [ANNA, "Анна"], [BOHDAN, "Богдан"], [VIRA, "Віра"]] as const) {
    users[id] = (await prisma.user.create({ data: { name, email: `u${id}@users.invalid`, password: "-", cabinetUserId: id } })).id;
  }
});

beforeEach(async () => {
  await prisma.planItemSubmission.deleteMany();
  await prisma.sharedDocument.deleteMany();
  await prisma.plan.deleteMany();
  await prisma.featureToggle.deleteMany();
  await setSwitch("plans", true);
  await setSwitch("documents", true);
  for (const id of [ANNA, BOHDAN, VIRA]) await assignPlan(prisma, users[id], "manual");
  // the backend's order: Anna, Bohdan, Vira, the one who never came
  ctx.students.mockReset().mockResolvedValue([
    { userId: ANNA, name: "Анна" },
    { userId: BOHDAN, name: "Богдан" },
    { userId: VIRA, name: "Віра" },
    { userId: NEVER, name: "Галина" },
  ]);
  ctx.session.value = { user: { id: users[MENTOR] } };
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("D150 — how many homeworks wait for review, per student", () => {
  it("counts a homework whose newest hand-in is «submitted», and only those", async () => {
    // Anna: 1 waits (handed in), 1 accepted, 1 returned — 1 waiting
    await homework(ANNA, 0, ["submitted"]);
    await homework(ANNA, 1, ["submitted", "accepted"]);
    await homework(ANNA, 2, ["submitted", "returned"]);
    // Bohdan: handed in again after a return, and a fresh one — 2 waiting
    await homework(BOHDAN, 0, ["submitted", "returned", "submitted"]);
    await homework(BOHDAN, 1, ["submitted"]);
    // Vira: a document with work, never handed in — 0
    await homework(VIRA, 0, []);
    expect(await pendingOf()).toEqual([
      [BOHDAN, 2],
      [ANNA, 1],
      [VIRA, 0],
      [NEVER, 0],
    ]);
  });

  it("D151: nobody waiting — the backend's order stays as it is, every count 0", async () => {
    expect(await pendingOf()).toEqual([
      [ANNA, 0],
      [BOHDAN, 0],
      [VIRA, 0],
      [NEVER, 0],
    ]);
  });

  it("equal counts keep the backend's order", async () => {
    await homework(VIRA, 0, ["submitted"]);
    await homework(ANNA, 0, ["submitted"]);
    expect(await pendingOf()).toEqual([
      [ANNA, 1],
      [VIRA, 1],
      [BOHDAN, 0],
      [NEVER, 0],
    ]);
  });

  it("the «Документи» switch off — nothing waits (and on, the same rows count again)", async () => {
    await homework(BOHDAN, 0, ["submitted"]);
    await setSwitch("documents", false);
    expect((await pendingOf()).map(([, n]) => n)).toEqual([0, 0, 0, 0]);
    await setSwitch("documents", true);
    expect(await pendingOf()).toContainEqual([BOHDAN, 1]);
  });
});
