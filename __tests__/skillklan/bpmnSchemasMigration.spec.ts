// @vitest-environment node
// Requirement — owner 2026-12-04, D154 (a shared document is a text or a BPMN
// schema), and the rule for migrations (a schema change never loses data):
//   · production has shared documents — texts, some under a homework, with mentors
//     and comments: after the upgrade every one of them is still there, the same,
//     and is a text;
//   · a document made after the upgrade with no kind is a text too;
//   · no drift between the migrations and schema.prisma.
// Real migration history, real Prisma CLI.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
const THIS = "20261204120000_shared_document_kind";
// The newest migration on main before this one: what production runs now.
const LAST_BEFORE = "20261203180000_homework_content_key";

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

async function withDb<T>(url: string, run: (db: PrismaClient) => Promise<T>): Promise<T> {
  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    return await run(db);
  } finally {
    await db.$disconnect();
  }
}

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-kind-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("shared document kind migration", () => {
  it("comes right after LAST_BEFORE", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    expect(names[names.indexOf(THIS) - 1]).toBe(LAST_BEFORE);
  });

  it("upgrade: every document stays the same — title, state, dates, homework, mentors, comments — and is a text", async () => {
    const url = `file:${path.join(dir, "upgrade.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before"), (n) => n <= LAST_BEFORE)], url);
    await withDb(url, async (db) => {
      for (const sql of [
        `INSERT INTO "User" (id, name, email, password, cabinetUserId) VALUES ('u', 'Анна', 'a@test.invalid', '-', 1001)`,
        `INSERT INTO "Plan" (id, userId, track, title) VALUES ('p', 'u', 'manual', 'QA')`,
        `INSERT INTO "PlanItem" (id, planId, kind, title, position) VALUES ('hw', 'p', 'homework', 'ДЗ 1', 0)`,
        `INSERT INTO "SharedDocument" (id, title, studentCabinetId, createdByCabinetId, state, planItemId, createdAt, updatedAt) VALUES ('d1', 'ДЗ 1', 1001, 1001, X'0102', 'hw', '2026-12-03 10:00:00', '2026-12-03 14:00:00')`,
        `INSERT INTO "SharedDocument" (id, title, studentCabinetId, createdByCabinetId, createdAt, updatedAt) VALUES ('d2', 'Вимоги', 1001, 1010, '2026-12-02 09:00:00', '2026-12-02 09:30:00')`,
        `INSERT INTO "SharedDocumentMentor" (documentId, mentorCabinetId) VALUES ('d2', 1010)`,
        `INSERT INTO "SharedDocumentComment" (id, documentId, authorCabinetId, authorName, body, createdAt) VALUES ('c1', 'd2', 1010, 'Ментор', 'Уточнити', '2026-12-02 09:40:00')`,
      ])
        await db.$executeRawUnsafe(sql);
    });
    const before = await withDb(url, (db) =>
      db.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT id, title, studentCabinetId, createdByCabinetId, hex(state) AS state, planItemId, createdAt, updatedAt FROM "SharedDocument" ORDER BY id`),
    );
    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      const after = await db.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT id, title, studentCabinetId, createdByCabinetId, hex(state) AS state, planItemId, createdAt, updatedAt FROM "SharedDocument" ORDER BY id`,
      );
      expect(after).toEqual(before);
      expect((await db.sharedDocument.findMany({ orderBy: { id: "asc" }, select: { id: true, kind: true } })).map((d) => [d.id, d.kind])).toEqual([
        ["d1", "text"],
        ["d2", "text"],
      ]);
      expect(await db.sharedDocumentMentor.count({ where: { documentId: "d2" } })).toBe(1);
      expect(await db.sharedDocumentComment.count({ where: { documentId: "d2" } })).toBe(1);
      // made after the upgrade with no kind — a text too
      const fresh = await db.sharedDocument.create({ data: { title: "Нове", studentCabinetId: 1001, createdByCabinetId: 1001 } });
      expect(fresh.kind).toBe("text");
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
