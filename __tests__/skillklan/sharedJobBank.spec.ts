// @vitest-environment node
import { PrismaClient } from "@prisma/client";
import { rmSync } from "node:fs";

const test = await vi.hoisted(async () => {
  const { makeTestDbUrl, pushSchema } = await import("../helpers/backupTestDb");
  const { url, dir } = makeTestDbUrl();
  const { writeFileSync } = await import("node:fs");
  writeFileSync(url.slice("file:".length), "");
  pushSchema(url);
  return { url, dir, directory: vi.fn(), viewer: vi.fn(), currentUser: vi.fn() };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { default: new PrismaClient({ datasources: { db: { url: test.url } } }) };
});
vi.mock("@/skillklan/mentorPlans", () => ({
  viewerCabinetId: test.viewer,
  sharedAnswer: (_key: string, ask: () => Promise<unknown>) => ask(),
}));
vi.mock("@/skillklan/cabinetApi", () => ({ getJobBankDirectory: test.directory }));

vi.mock("@/utils/user.utils", () => ({ getCurrentUser: test.currentUser }));

import db from "@/lib/db";
import { loadJobBank, loadSharedBankRows } from "@/skillklan/jobBank";

const fixture = new PrismaClient({ datasources: { db: { url: test.url } } });
const students = new Map([
  [1001, { userId: 1001, firstName: "Test", fullName: "Test Student" }],
  [1007, { userId: 1007, firstName: null, fullName: "Student" }],
]);
let ownUserId: string;
const date = new Date("2026-11-25T12:00:00Z");

beforeAll(async () => {
  const [own, other, excluded] = await Promise.all([1001, 1007, 1005].map((cabinetUserId) =>
    fixture.user.create({ data: { name: "Student", email: `${cabinetUserId}@example.invalid`, password: "-", cabinetUserId } }),
  ));
  ownUserId = own.id;
  const [newStatus, offerStatus, title, company] = await Promise.all([
    fixture.jobStatus.create({ data: { label: "New", value: "new" } }),
    fixture.jobStatus.create({ data: { label: "Offer Accepted", value: "offer-accepted" } }),
    fixture.jobTitle.create({ data: { label: "QA", value: "QA", createdBy: own.id } }),
    fixture.company.create({ data: { label: "Acme", value: "Acme", createdBy: own.id } }),
  ]);
  const createJob = (id: string, userId: string, statusId: string, applied: boolean) => fixture.job.create({
    data: {
      id, userId, statusId, applied, appliedDate: applied ? date : null,
      createdAt: date, jobType: "FT", description: "private content", jobTitleId: title.id, companyId: company.id,
    },
  });
  await Promise.all([
    createJob("own-applied", own.id, newStatus.id, true),
    createJob("other-offer", other.id, offerStatus.id, true),
    createJob("other-draft", other.id, newStatus.id, false),
    createJob("excluded-applied", excluded.id, offerStatus.id, true),
  ]);
});

beforeEach(() => {
  test.viewer.mockResolvedValue(1001);
  test.currentUser.mockResolvedValue({ id: ownUserId });
  test.directory.mockResolvedValue({ students, canViewStudentBanks: false });
});

afterAll(async () => {
  await Promise.all([fixture.$disconnect(), db.$disconnect()]);
  rmSync(test.dir, { recursive: true, force: true });
});

it("shows shared applications, hides drafts and excluded students, and exposes only the first name", async () => {
  const result = await loadJobBank({});
  expect(result?.rows.map((row) => row.id).sort()).toEqual(["other-offer", "own-applied"]);
  expect(result?.rows.find((row) => row.id === "own-applied")?.firstName).toBe("Test");
  expect(result?.rows.find((row) => row.id === "other-offer")?.firstName).toBeNull();
  expect(JSON.stringify(result)).not.toContain("Test Student");
  expect(result?.rows[0]).not.toHaveProperty("description");
});

it("filters by company, offer outcome and the personal feed date", async () => {
  expect((await loadJobBank({ offersOnly: true, company: "acme" }))?.rows.map((row) => row.id)).toEqual(["other-offer"]);
  expect((await loadJobBank({ offersOnly: true, company: "other" }))?.rows).toEqual([]);
  test.directory.mockResolvedValue(null);
  expect((await loadJobBank({ personal: true, day: { start: date, end: date } }))?.rows.map((row) => row.id)).toEqual(["own-applied"]);
});

it("rejects direct access for students and allows mentors to open another mentor's student bank", async () => {
  expect(await loadJobBank({ studentId: 1007 })).toBeNull();
  test.viewer.mockResolvedValue(1004);
  test.directory.mockResolvedValue({ students, canViewStudentBanks: true });
  const bank = await loadJobBank({ studentId: 1007 });
  expect(bank?.rows.map((row) => row.id).sort()).toEqual(["other-draft", "other-offer"]);
  expect(await loadJobBank({ studentId: 1005 })).toBeNull();
});

it("fails closed without a directory or a cabinet identity", async () => {
  test.directory.mockResolvedValue(null);
  expect(await loadJobBank({})).toBeNull();
  test.viewer.mockResolvedValue(null);
  expect(await loadJobBank({ studentId: 1007 })).toBeNull();
});

// D209 table rows, same visibility as before: a student sees everyone's
// applications, interviews and offers signed with the first name only (D180),
// never drafts or excluded students; the posting link comes along (D211); a
// mentor opens one student's complete bank (D181); a student cannot.
describe("loadSharedBankRows", () => {
  it("gives a student the shared rows only, with first names and no full names", async () => {
    const loaded = await loadSharedBankRows({});
    expect(loaded?.rows.map((row) => row.id).sort()).toEqual(["other-offer", "own-applied"]);
    expect(loaded?.rows.find((row) => row.id === "own-applied")).toMatchObject({ firstName: "Test", company: "Acme", title: "QA", jobUrl: null });
    expect(JSON.stringify(loaded?.rows)).not.toContain("Test Student");
    expect(JSON.stringify(loaded?.rows)).not.toContain("private content");
    expect(await loadSharedBankRows({ studentId: 1007 })).toBeNull();
  });

  it("opens one student's complete bank for a mentor, drafts included", async () => {
    test.viewer.mockResolvedValue(1004);
    test.directory.mockResolvedValue({ students, canViewStudentBanks: true });
    expect((await loadSharedBankRows({ studentId: 1007 }))?.rows.map((row) => row.id).sort()).toEqual(["other-draft", "other-offer"]);
    expect(await loadSharedBankRows({ studentId: 1005 })).toBeNull();
  });

  it("fails closed without a directory", async () => {
    test.directory.mockResolvedValue(null);
    expect(await loadSharedBankRows({})).toBeNull();
  });
});
