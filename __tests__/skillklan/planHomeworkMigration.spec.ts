// @vitest-environment node
// Requirement — owner 2026-12-03, D141–D148 (a homework's document and its
// hand-ins), and the rule for migrations (a schema change never loses data):
//   · production already has shared documents with text, mentors and comments
//     (stage 1, 1b, 2): after the upgrade every one of them is still there with
//     the same id, title, text and dates, its mentors and comments still attached,
//     and it is under no homework;
//   · the rebuilt table keeps its links: deleting a document still takes its
//     mentors and comments (and nobody else's); the database has no broken link;
//   · one document per homework; taking a plan back keeps the document (the link
//     becomes empty) and takes the hand-ins of that plan;
//   · no drift between the migrations and schema.prisma.
// Real migration history, real Prisma CLI.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
const THIS = "20261203120000_plan_homework_documents";
// The newest migration on main before this one: what production runs now.
const LAST_BEFORE = "20261202160000_shared_document_comments";

function prisma(args: string[], url: string): string {
  return execFileSync("npx", ["prisma", ...args], { cwd: ROOT, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" }).toString();
}

function stageMigrations(dir: string, keep: (name: string) => boolean): string {
  const target = path.join(dir, "prisma");
  fs.mkdirSync(path.join(target, "migrations"), { recursive: true });
  fs.copyFileSync(path.join(PRISMA_DIR, "schema.prisma"), path.join(target, "schema.prisma"));
  const migrations = path.join(PRISMA_DIR, "migrations");
  for (const name of fs.readdirSync(migrations)) {
    const from = path.join(migrations, name);
    if (fs.statSync(from).isDirectory()) {
      if (keep(name)) fs.cpSync(from, path.join(target, "migrations", name), { recursive: true });
    } else {
      fs.copyFileSync(from, path.join(target, "migrations", name));
    }
  }
  return path.join(target, "schema.prisma");
}

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-homework-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

async function withDb<T>(url: string, run: (db: PrismaClient) => Promise<T>): Promise<T> {
  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    return await run(db);
  } finally {
    await db.$disconnect();
  }
}

describe("plan homework documents migration", () => {
  it("comes right after LAST_BEFORE", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    expect(names[names.indexOf(THIS) - 1]).toBe(LAST_BEFORE);
  });

  // D146 fix (2026-12-03): a hand-in keeps the work's fingerprint. Production already
  // has hand-ins from the first release: they stay as they are, with no fingerprint.
  it("the fingerprint column: existing hand-ins stay, with no fingerprint", async () => {
    const url = `file:${path.join(dir, "key.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before-key"), (n) => n <= THIS)], url);
    await withDb(url, async (db) => {
      for (const sql of [
        `INSERT INTO "User" (id, name, email, password, cabinetUserId) VALUES ('u', 'Анна', 'a@test.invalid', '-', 1001)`,
        `INSERT INTO "Plan" (id, userId, track, title) VALUES ('p', 'u', 'manual', 'QA')`,
        `INSERT INTO "PlanItem" (id, planId, kind, title, position) VALUES ('hw', 'p', 'homework', 'ДЗ 1', 0)`,
        `INSERT INTO "SharedDocument" (id, title, studentCabinetId, createdByCabinetId, planItemId, updatedAt) VALUES ('d', 'ДЗ 1', 1001, 1001, 'hw', '2026-12-03 14:00:00')`,
        `INSERT INTO "PlanItemSubmission" (id, planItemId, documentId, state, byCabinetId, createdAt) VALUES ('s1', 'hw', 'd', 'submitted', 1001, '2026-12-03 14:08:00')`,
        `INSERT INTO "PlanItemSubmission" (id, planItemId, documentId, state, byCabinetId, createdAt) VALUES ('s2', 'hw', 'd', 'accepted', 1010, '2026-12-03 14:20:00')`,
      ])
        await db.$executeRawUnsafe(sql);
    });
    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      expect((await db.planItemSubmission.findMany({ orderBy: { id: "asc" } })).map((r) => [r.id, r.state, r.byCabinetId, r.contentKey])).toEqual([
        ["s1", "submitted", 1001, null],
        ["s2", "accepted", 1010, null],
      ]);
    });
  }, 120_000);

  it("upgrade: every document keeps its id, title, text, dates, mentors and comments; none is under a homework", async () => {
    const url = `file:${path.join(dir, "upgrade.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before"), (n) => n <= LAST_BEFORE)], url);
    const rows = [
      `INSERT INTO "SharedDocument" (id, title, studentCabinetId, createdByCabinetId, state, createdAt, updatedAt)
         VALUES ('d1', 'Вимоги до застосунку', 1001, 1010, X'01020304', '2026-12-02 10:00:00', '2026-12-02 11:30:00')`,
      `INSERT INTO "SharedDocument" (id, title, studentCabinetId, createdByCabinetId, state, createdAt, updatedAt)
         VALUES ('d2', 'Порожній', 1002, 1002, NULL, '2026-12-02 12:00:00', '2026-12-02 12:00:00')`,
      `INSERT INTO "SharedDocumentMentor" (documentId, mentorCabinetId, attachedAt) VALUES ('d1', 1010, '2026-12-02 10:00:00')`,
      `INSERT INTO "SharedDocumentMentor" (documentId, mentorCabinetId, attachedAt) VALUES ('d1', 1011, '2026-12-02 10:00:00')`,
      `INSERT INTO "SharedDocumentComment" (id, documentId, threadId, authorCabinetId, authorName, body, quote, createdAt)
         VALUES ('c1', 'd1', NULL, 1001, 'Анна', 'Не зрозуміла', 'Вимоги', '2026-12-02 10:10:00')`,
      `INSERT INTO "SharedDocumentComment" (id, documentId, threadId, authorCabinetId, authorName, body, createdAt)
         VALUES ('c2', 'd1', 'c1', 1010, 'Ментор', 'Опиши ролі', '2026-12-02 10:20:00')`,
    ];
    await withDb(url, async (db) => {
      for (const sql of rows) await db.$executeRawUnsafe(sql);
    });
    const before = await withDb(url, (db) =>
      db.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT id, title, studentCabinetId, createdByCabinetId, hex(state) AS state, createdAt, updatedAt FROM "SharedDocument" ORDER BY id`),
    );

    prisma(["migrate", "deploy"], url);

    await withDb(url, async (db) => {
      const after = await db.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT id, title, studentCabinetId, createdByCabinetId, hex(state) AS state, createdAt, updatedAt FROM "SharedDocument" ORDER BY id`,
      );
      expect(after).toEqual(before);
      expect((await db.sharedDocument.findMany({ select: { planItemId: true } })).map((d) => d.planItemId)).toEqual([null, null]);
      expect(await db.sharedDocumentMentor.count({ where: { documentId: "d1" } })).toBe(2);
      expect((await db.sharedDocumentComment.findMany({ orderBy: { id: "asc" } })).map((c) => [c.id, c.documentId, c.threadId])).toEqual([
        ["c1", "d1", null],
        ["c2", "d1", "c1"],
      ]);
      expect(await db.planItemSubmission.count()).toBe(0);
      expect(await db.$queryRawUnsafe<unknown[]>(`PRAGMA foreign_key_check`)).toEqual([]);

      // The rebuilt table still takes its mentors and comments with it, and nobody else's.
      await db.sharedDocument.delete({ where: { id: "d1" } });
      expect(await db.sharedDocumentMentor.count()).toBe(0);
      expect(await db.sharedDocumentComment.count()).toBe(0);
      expect(await db.sharedDocument.count()).toBe(1);
    });
  }, 120_000);

  it("one document per homework; taking the plan back keeps the document and takes the hand-ins", async () => {
    const url = `file:${path.join(dir, "rows.db")}`;
    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      const user = await db.user.create({ data: { name: "Анна", email: "a@test.invalid", password: "-", cabinetUserId: 1001 } });
      const plan = await db.plan.create({ data: { userId: user.id, track: "manual", title: "QA" } });
      const hw = await db.planItem.create({ data: { planId: plan.id, kind: "homework", title: "ДЗ 1", position: 0 } });
      const doc = await db.sharedDocument.create({ data: { title: "ДЗ 1", studentCabinetId: 1001, createdByCabinetId: 1001, planItemId: hw.id } });
      await expect(
        db.sharedDocument.create({ data: { title: "Друге", studentCabinetId: 1001, createdByCabinetId: 1001, planItemId: hw.id } }),
      ).rejects.toThrow(/Unique constraint/);
      await db.planItemSubmission.create({ data: { planItemId: hw.id, documentId: doc.id, state: "submitted", byCabinetId: 1001 } });

      await db.plan.delete({ where: { id: plan.id } });

      expect(await db.sharedDocument.findUnique({ where: { id: doc.id }, select: { planItemId: true, title: true } })).toEqual({
        planItemId: null,
        title: "ДЗ 1",
      });
      expect(await db.planItemSubmission.count()).toBe(0);
    });
  }, 120_000);

  it("the migrations and schema.prisma describe the same database (no drift)", () => {
    const url = `file:${path.join(dir, "drift.db")}`;
    prisma(["migrate", "deploy"], url);
    expect(() =>
      prisma(["migrate", "diff", "--from-url", url, "--to-schema-datamodel", path.join(PRISMA_DIR, "schema.prisma"), "--exit-code"], url),
    ).not.toThrow();
  }, 120_000);
});
