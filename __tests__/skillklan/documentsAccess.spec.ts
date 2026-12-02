// @vitest-environment node
// Requirement — owner 2026-12-02 (D119–D126) and the stage-1 choice «Спершу
// створює ментор»; rules §2.3 (fail closed) and §3.4 (revoked ≤ 5 minutes):
//   · a document is opened by its student (while the backend lets them in) and
//     by a mentor attached to it while the backend still counts the student as
//     theirs (D123) — nobody else: not another student, not another mentor;
//   · a new mentor of the student does not get the older documents (D125);
//     an attached mentor who lost the student is out (D125), and so is everyone
//     when the student is excluded — the backend's lists no longer have them (D124);
//   · the backend not answering means no (fail closed);
//   · the switch off → nobody, and every action refuses (paired with on);
//   · a mentor starts a document only for a student of their own list, asked
//     now, and is attached to it; a title is 1–200 characters;
//   · stage 1b (owner 2026-12-02, D120, D126): a new document is attached to ALL
//     of the student's current mentors — the backend's «mentors of a student»,
//     asked now — whether a mentor or the student starts it; a student without a
//     mentor starts one too and only they see it («Створюємо, бачить лише він»);
//     that answer missing means no document (fail closed);
//   · edits reuse the stream's answer for at most GRANT_MS, and the stream
//     asks again each time it opens, at least every STREAM_MAX_MS — together with
//     the 30 s a backend answer is shared, within 5 minutes.
// Real SQLite with the current schema, real Prisma; the backend is a fake of
// the cabinet API functions with the contract's shapes.
import { PrismaClient } from "@prisma/client";

const ctx = await vi.hoisted(async () => {
  const helpers = await import("../helpers/backupTestDb");
  const { url, dir } = helpers.makeTestDbUrl();
  helpers.pushSchema(url);
  return {
    url,
    dir,
    session: { value: null as null | { user: { id: string; name?: string } } },
    // mentorId → that mentor's students, as the backend lists them for the mentor
    lists: new Map<number, { userId: number; name: string }[] | null>(),
    mentors: new Set<number>(),
    excluded: new Set<number>(),
    calls: { students: 0, access: 0 },
    // «mentors of a student» does not answer
    mentorsDown: { value: false },
  };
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
  // The backend answers for the viewer: a mentor's own students (any other
  // mentorId → empty, as the contract says); `null` — no answer.
  listMentorStudents: async (viewer: number, mentorId: number) => {
    ctx.calls.students++;
    if (viewer !== mentorId) return [];
    const list = ctx.lists.get(viewer);
    return list === undefined ? [] : list;
  },
  getViewerMentor: async (viewer: number) => ({
    mentor: ctx.mentors.has(viewer) ? { mentorId: viewer, name: `Mentor ${viewer}`, direction: "BA" } : null,
  }),
  // «Mentors of a student»: by the same lists (the backend's one rule), only to
  // the student or one of their mentors; `null` — no answer.
  listStudentMentors: async (viewer: number, studentId: number) => {
    if (ctx.mentorsDown.value) return null;
    const of = [...ctx.lists.entries()].filter(([, list]) => list?.some((s) => s.userId === studentId)).map(([m]) => m);
    if (viewer !== studentId && !of.includes(viewer)) return [];
    return of.map((mentorId) => ({ mentorId, name: `Mentor ${mentorId}`, direction: "BA" }));
  },
  getCabinetAccess: async (id: number) => {
    ctx.calls.access++;
    return { allowed: !ctx.excluded.has(id), role: "student" };
  },
}));

import { createDocument, createOwnDocument, renameDocument } from "@/actions/document.actions";
import { GRANT_MS, openDocument } from "@/skillklan/documents/session";
import { loadDocumentsOverview } from "@/skillklan/documents/list";
import { STREAM_MAX_MS } from "@/skillklan/documents/protocol";
import { ACCESS_SHARE_MS } from "@/skillklan/accessRecheck";

const prisma = new PrismaClient({ datasources: { db: { url: ctx.url } } });

// Cabinet ids: students 1001 (Анна), 1002 (Богдан); mentors 1010, 1011.
const ANNA = 1001;
const BOHDAN = 1002;
const MENTOR = 1010;
const OTHER_MENTOR = 1011;
const users: Record<number, string> = {};

const as = (cabinetId: number | null) => {
  ctx.session.value = cabinetId === null ? null : { user: { id: users[cabinetId] } };
};
const setSwitch = (enabled: boolean) =>
  prisma.featureToggle.upsert({ where: { key: "documents" }, create: { key: "documents", enabled }, update: { enabled } });
const clearShared = () => {
  const g = globalThis as unknown as Record<string, Map<unknown, unknown> | undefined>;
  g.skillklanSharedMentorLists?.clear();
  g.skillklanSharedAccessChecks?.clear();
  g.skillklanDocumentGrants?.clear();
};
const clearBackendAnswers = () => {
  const g = globalThis as unknown as Record<string, Map<unknown, unknown> | undefined>;
  g.skillklanSharedMentorLists?.clear();
  g.skillklanSharedAccessChecks?.clear();
};
const newDoc = (student: number, mentors: number[], title = "Вимоги") =>
  prisma.sharedDocument.create({
    data: {
      title,
      studentCabinetId: student,
      createdByCabinetId: mentors[0] ?? student,
      mentors: { create: mentors.map((m) => ({ mentorCabinetId: m })) },
    },
  });

beforeAll(async () => {
  for (const [id, name] of [
    [ANNA, "Анна"],
    [BOHDAN, "Богдан"],
    [MENTOR, "Ментор"],
    [OTHER_MENTOR, "Інший ментор"],
  ] as const) {
    users[id] = (
      await prisma.user.create({ data: { name, email: `u-${id}@users.invalid`, password: "-", cabinetUserId: id } })
    ).id;
  }
  users[0] = (await prisma.user.create({ data: { name: "Dev", email: "dev@users.invalid", password: "-" } })).id;
});

beforeEach(async () => {
  clearShared();
  vi.useRealTimers();
  await prisma.sharedDocument.deleteMany();
  await prisma.featureToggle.deleteMany();
  await setSwitch(true);
  ctx.lists.clear();
  ctx.mentors.clear();
  ctx.excluded.clear();
  ctx.calls.students = 0;
  ctx.calls.access = 0;
  ctx.mentorsDown.value = false;
  ctx.mentors.add(MENTOR).add(OTHER_MENTOR);
  ctx.lists.set(MENTOR, [{ userId: ANNA, name: "Анна" }]);
  ctx.lists.set(OTHER_MENTOR, [{ userId: BOHDAN, name: "Богдан" }]);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("who opens a document", () => {
  it("its student, and the attached mentor whose list has the student", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    as(ANNA);
    expect(await openDocument(doc.id, { fresh: true })).toMatchObject({ ok: true, role: "student" });
    as(MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toMatchObject({ ok: true, role: "mentor" });
  });

  it("not another student, not another mentor — and both look like «not found»", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    as(BOHDAN);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
    as(OTHER_MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
    expect(await openDocument("no-such-id", { fresh: true })).toEqual({ ok: false, status: 404 });
  });

  it("D125: a new mentor of the student is not given the older documents", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    ctx.lists.set(OTHER_MENTOR, [{ userId: ANNA, name: "Анна" }]); // Анна now has OTHER_MENTOR too
    as(OTHER_MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
    // paired: once attached (what the admin will do), the same mentor opens it
    await prisma.sharedDocumentMentor.create({ data: { documentId: doc.id, mentorCabinetId: OTHER_MENTOR } });
    expect(await openDocument(doc.id, { fresh: true })).toMatchObject({ ok: true, role: "mentor" });
  });

  it("D125: the attached mentor who lost the student is out", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    ctx.lists.set(MENTOR, [{ userId: BOHDAN, name: "Богдан" }]);
    as(MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
  });

  it("D124: an excluded student is out, and so is their mentor (the backend lists them no more)", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    ctx.excluded.add(ANNA);
    ctx.lists.set(MENTOR, []);
    as(ANNA);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
    as(MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
    // the document itself stays
    expect(await prisma.sharedDocument.count({ where: { id: doc.id } })).toBe(1);
  });

  it("the backend not answering is a no (fail closed)", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    ctx.lists.set(MENTOR, null);
    as(MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
  });

  it("no session → 401; an account without a cabinet id opens nothing", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    as(null);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 401 });
    ctx.session.value = { user: { id: users[0] } };
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 401 });
  });

  it("the switch off → nobody, the student included (paired with on)", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    as(ANNA);
    expect(await openDocument(doc.id, { fresh: true })).toMatchObject({ ok: true });
    await setSwitch(false);
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
    expect(await openDocument(doc.id, { fresh: false })).toEqual({ ok: false, status: 404 });
  });
});

describe("revoked within 5 minutes", () => {
  it("the bound adds up: a stream lives ≤ STREAM_MAX_MS, an edit reuses its answer ≤ GRANT_MS, plus the 30 s share", () => {
    expect(GRANT_MS).toBeLessThanOrEqual(STREAM_MAX_MS);
    expect(STREAM_MAX_MS + ACCESS_SHARE_MS).toBeLessThanOrEqual(5 * 60 * 1000);
  });

  it("an edit reuses the stream's answer (no backend call), and asks again once GRANT_MS has passed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const doc = await newDoc(ANNA, [MENTOR]);
    as(MENTOR);
    expect(await openDocument(doc.id, { fresh: true })).toMatchObject({ ok: true });
    const asked = ctx.calls.students;

    // the mentor loses the student; edits within GRANT_MS still pass, without asking
    ctx.lists.set(MENTOR, []);
    vi.setSystemTime(Date.now() + GRANT_MS - 1000);
    expect(await openDocument(doc.id, { fresh: false })).toMatchObject({ ok: true });
    expect(ctx.calls.students).toBe(asked);

    // past GRANT_MS the backend is asked again, and the answer is no
    vi.setSystemTime(Date.now() + 2000);
    // the 30 s shared backend answers have long expired by now as well — the
    // document grants are left as they are: their own expiry is what is tested
    clearBackendAnswers();
    expect(await openDocument(doc.id, { fresh: false })).toEqual({ ok: false, status: 404 });
    expect(ctx.calls.students).toBeGreaterThan(asked);
  });

  it("opening the stream (fresh) asks the backend every time — a revoked student is out at once", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    as(ANNA);
    expect(await openDocument(doc.id, { fresh: true })).toMatchObject({ ok: true });
    ctx.excluded.add(ANNA);
    clearShared();
    expect(await openDocument(doc.id, { fresh: true })).toEqual({ ok: false, status: 404 });
  });
});

describe("a mentor starts a document", () => {
  it("for a student of their own list: created, the mentor attached, the title cleaned", async () => {
    as(MENTOR);
    const result = await createDocument(ANNA, "  Вимоги   до застосунку ");
    expect(result).toMatchObject({ success: true });
    const id = (result as { data: { id: string } }).data.id;
    const row = await prisma.sharedDocument.findUniqueOrThrow({ where: { id }, include: { mentors: true } });
    expect(row).toMatchObject({ title: "Вимоги до застосунку", studentCabinetId: ANNA, createdByCabinetId: MENTOR, state: null });
    expect(row.mentors.map((m) => m.mentorCabinetId)).toEqual([MENTOR]);
  });

  it("not for someone else's student, not as a student, not when the list cannot be loaded — nothing created", async () => {
    as(MENTOR);
    expect(await createDocument(BOHDAN, "Чуже")).toMatchObject({ success: false });
    as(ANNA);
    expect(await createDocument(ANNA, "Сама собі")).toMatchObject({ success: false });
    as(MENTOR);
    ctx.lists.set(MENTOR, null);
    clearShared();
    expect(await createDocument(ANNA, "Без відповіді")).toMatchObject({ success: false });
    expect(await prisma.sharedDocument.count()).toBe(0);
  });

  it("a title of 1–200 characters; the student id must be a positive integer", async () => {
    as(MENTOR);
    expect(await createDocument(ANNA, "   ")).toMatchObject({ success: false });
    expect(await createDocument(ANNA, "x".repeat(201))).toMatchObject({ success: false });
    expect(await createDocument(String(ANNA), "Назва")).toMatchObject({ success: false });
    expect(await createDocument(ANNA, "x".repeat(200))).toMatchObject({ success: true });
    expect(await prisma.sharedDocument.count()).toBe(1);
  });

  it("the switch off → refused (paired with on)", async () => {
    as(MENTOR);
    await setSwitch(false);
    expect(await createDocument(ANNA, "Вимкнено")).toMatchObject({ success: false });
    expect(await prisma.sharedDocument.count()).toBe(0);
    await setSwitch(true);
    expect(await createDocument(ANNA, "Увімкнено")).toMatchObject({ success: true });
  });

  it("a participant renames it; someone else cannot", async () => {
    const doc = await newDoc(ANNA, [MENTOR]);
    as(BOHDAN);
    expect(await renameDocument(doc.id, "Чужа назва")).toMatchObject({ success: false });
    as(ANNA);
    expect(await renameDocument(doc.id, "Нова назва")).toMatchObject({ success: true });
    expect((await prisma.sharedDocument.findUniqueOrThrow({ where: { id: doc.id } })).title).toBe("Нова назва");
  });
});

describe("stage 1b — every current mentor of the student; a student starts their own", () => {
  const attached = async (id: string) =>
    (await prisma.sharedDocumentMentor.findMany({ where: { documentId: id }, orderBy: { mentorCabinetId: "asc" } })).map(
      (m) => m.mentorCabinetId,
    );
  const idOf = (r: unknown) => (r as { data: { id: string } }).data.id;

  it("D126: a mentor starts one for a student of two mentors — both attached, and the other mentor opens it", async () => {
    ctx.lists.set(OTHER_MENTOR, [{ userId: ANNA, name: "Анна" }, { userId: BOHDAN, name: "Богдан" }]);
    as(MENTOR);
    const result = await createDocument(ANNA, "Спільний план");
    expect(result).toMatchObject({ success: true });
    expect(await attached(idOf(result))).toEqual([MENTOR, OTHER_MENTOR]);
    as(OTHER_MENTOR);
    expect(await openDocument(idOf(result), { fresh: true })).toMatchObject({ ok: true, role: "mentor" });
    const overview = await loadDocumentsOverview(OTHER_MENTOR);
    const anna = (overview.students as { userId: number; documents: { title: string }[] }[]).find((s) => s.userId === ANNA);
    expect(anna?.documents.map((d) => d.title)).toEqual(["Спільний план"]);
  });

  it("the student's mentors not answered → a mentor starts nothing (fail closed)", async () => {
    as(MENTOR);
    ctx.mentorsDown.value = true;
    expect(await createDocument(ANNA, "Без відповіді")).toMatchObject({ success: false });
    expect(await prisma.sharedDocument.count()).toBe(0);
  });

  it("D120: a student starts their own — it is theirs, attached to their mentor, who opens it; another mentor does not", async () => {
    as(ANNA);
    const result = await createOwnDocument("  Мій   BRD ");
    expect(result).toMatchObject({ success: true });
    const row = await prisma.sharedDocument.findUniqueOrThrow({ where: { id: idOf(result) } });
    expect(row).toMatchObject({ title: "Мій BRD", studentCabinetId: ANNA, createdByCabinetId: ANNA });
    expect(await attached(row.id)).toEqual([MENTOR]);
    expect(await openDocument(row.id, { fresh: true })).toMatchObject({ ok: true, role: "student" });
    as(MENTOR);
    expect(await openDocument(row.id, { fresh: true })).toMatchObject({ ok: true, role: "mentor" });
    as(OTHER_MENTOR);
    expect(await openDocument(row.id, { fresh: true })).toEqual({ ok: false, status: 404 });
  });

  it("a student of two mentors starts one — both attached (D126)", async () => {
    ctx.lists.set(OTHER_MENTOR, [{ userId: ANNA, name: "Анна" }]);
    as(ANNA);
    const result = await createOwnDocument("Для обох");
    expect(await attached(idOf(result))).toEqual([MENTOR, OTHER_MENTOR]);
  });

  it("a student without a mentor: created, and only they see it (owner 2026-12-02)", async () => {
    ctx.lists.set(OTHER_MENTOR, []); // Богдан has no mentor now
    as(BOHDAN);
    const result = await createOwnDocument("Сам собі");
    expect(result).toMatchObject({ success: true });
    expect(await attached(idOf(result))).toEqual([]);
    expect(await openDocument(idOf(result), { fresh: true })).toMatchObject({ ok: true, role: "student" });
    as(OTHER_MENTOR);
    expect(await openDocument(idOf(result), { fresh: true })).toEqual({ ok: false, status: 404 });
  });

  it("the student's mentors not answered → nothing created; not «no mentor» (fail closed)", async () => {
    as(ANNA);
    ctx.mentorsDown.value = true;
    expect(await createOwnDocument("Без відповіді")).toMatchObject({ success: false });
    expect(await prisma.sharedDocument.count()).toBe(0);
  });

  it("no session or no cabinet id → refused; a title of 1–200; the switch off → refused (paired with on)", async () => {
    as(null);
    expect(await createOwnDocument("Анонім")).toMatchObject({ success: false });
    ctx.session.value = { user: { id: users[0] } };
    expect(await createOwnDocument("Без кабінету")).toMatchObject({ success: false });
    as(ANNA);
    expect(await createOwnDocument("   ")).toMatchObject({ success: false });
    await setSwitch(false);
    expect(await createOwnDocument("Вимкнено")).toMatchObject({ success: false });
    expect(await prisma.sharedDocument.count()).toBe(0);
    await setSwitch(true);
    expect(await createOwnDocument("Увімкнено")).toMatchObject({ success: true });
  });
});

describe("the «Документи» page", () => {
  it("a mentor sees each of their students with the documents attached to them — not another mentor's", async () => {
    const mine = await newDoc(ANNA, [MENTOR], "Моє");
    await newDoc(ANNA, [OTHER_MENTOR], "Іншого ментора");
    await newDoc(BOHDAN, [OTHER_MENTOR], "Богдана");
    const overview = await loadDocumentsOverview(MENTOR);
    expect(overview.own).toEqual([]);
    expect(overview.students).toEqual([
      { userId: ANNA, name: "Анна", documents: [expect.objectContaining({ id: mine.id, title: "Моє" })] },
    ]);
  });

  it("a student sees their own documents; a mentor's failed list is said so", async () => {
    await newDoc(ANNA, [MENTOR], "Анни");
    await newDoc(BOHDAN, [OTHER_MENTOR], "Богдана");
    const student = await loadDocumentsOverview(ANNA);
    expect(student.students).toBeNull();
    expect(student.own.map((d) => d.title)).toEqual(["Анни"]);
    ctx.lists.set(MENTOR, null);
    expect((await loadDocumentsOverview(MENTOR)).students).toBe("failed");
  });
});
