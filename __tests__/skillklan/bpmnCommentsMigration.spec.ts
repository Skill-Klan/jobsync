// @vitest-environment node
// Requirement — owner 2026-12-04, D163–D166 (comments on a schema's elements), and the
// rule for migrations (a schema change never loses data):
//   · production has comments on texts — threads, replies, resolved ones: after the
//     upgrade every one is still there, the same, and about no element;
//   · a comment made after the upgrade with no element is about none either;
//   · no drift between the migrations and schema.prisma.
// Real migration history, real Prisma CLI.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
const THIS = "20261204200000_comment_element";
// The newest migration on main before this one: what production runs now.
const LAST_BEFORE = "20261204160000_shared_document_trash";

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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-element-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("comment element migration", () => {
  it("comes right after LAST_BEFORE", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    expect(names[names.indexOf(THIS) - 1]).toBe(LAST_BEFORE);
  });

  it("upgrade: every comment stays the same — thread, reply, body, quote, resolved — and is about no element", async () => {
    const url = `file:${path.join(dir, "upgrade.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before"), (n) => n <= LAST_BEFORE)], url);
    await withDb(url, async (db) => {
      for (const sql of [
        `INSERT INTO "SharedDocument" (id, title, studentCabinetId, createdByCabinetId, createdAt, updatedAt) VALUES ('d', 'Вимоги', 1001, 1010, '2026-12-02 09:00:00', '2026-12-02 09:30:00')`,
        `INSERT INTO "SharedDocumentComment" (id, documentId, authorCabinetId, authorName, body, quote, createdAt, resolvedAt, resolvedByCabinetId) VALUES ('c1', 'd', 1010, 'Ментор', 'Уточнити', 'фрагмент', '2026-12-02 09:40:00', '2026-12-02 10:00:00', 1010)`,
        `INSERT INTO "SharedDocumentComment" (id, documentId, threadId, authorCabinetId, authorName, body, createdAt) VALUES ('c2', 'd', 'c1', 1001, 'Анна', 'Готово', '2026-12-02 09:50:00')`,
      ])
        await db.$executeRawUnsafe(sql);
    });
    const cols = `id, documentId, threadId, authorCabinetId, authorName, body, quote, createdAt, resolvedAt, resolvedByCabinetId`;
    const before = await withDb(url, (db) => db.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT ${cols} FROM "SharedDocumentComment" ORDER BY id`));
    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      expect(await db.$queryRawUnsafe(`SELECT ${cols} FROM "SharedDocumentComment" ORDER BY id`)).toEqual(before);
      expect((await db.sharedDocumentComment.findMany({ orderBy: { id: "asc" } })).map((c) => [c.id, c.elementId])).toEqual([
        ["c1", null],
        ["c2", null],
      ]);
      const fresh = await db.sharedDocumentComment.create({ data: { id: "c3", documentId: "d", authorCabinetId: 1001, authorName: "Анна", body: "Нове" } });
      expect(fresh.elementId).toBeNull();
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
