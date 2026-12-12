// @vitest-environment node
// Requirement — owner 2026-12-09 («Так, R2»): the resume editor keeps each
// resume's PDF look (template and appearance) in the resume itself, and the
// rule for migrations (a schema change never loses data):
//   · production resumes, with their contact info and sections, are the same
//     after the upgrade, and have no look chosen yet (null — the editor then
//     starts from the browser's last choice, as before);
//   · a resume can keep a look;
//   · no drift between the migrations and schema.prisma.
// Real migration history, real Prisma CLI.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
const THIS = "20261209150000_resume_export_settings";
// The newest migration on main before this one: what production runs now.
const LAST_BEFORE = "20261209120000_resume_extra_sections";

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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-r2-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const SNAPSHOT = [
  `SELECT id, profileId, title, createdAt, updatedAt, FileId, reviewData FROM "Resume" ORDER BY id`,
  `SELECT id, resumeId, sectionTitle, sectionType FROM "ResumeSection" ORDER BY id`,
  `SELECT id, resumeId, firstName, lastName, email FROM "ContactInfo" ORDER BY id`,
  `SELECT id, name, level, resumeSectionId FROM "ResumeLanguage" ORDER BY id`,
];

describe("resume export settings migration", () => {
  it("comes right after LAST_BEFORE", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    expect(names[names.indexOf(THIS) - 1]).toBe(LAST_BEFORE);
  });

  it("upgrade: every resume stays the same, with no look chosen, and can keep one", async () => {
    const url = `file:${path.join(dir, "upgrade.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before"), (n) => n <= LAST_BEFORE)], url);
    await withDb(url, async (db) => {
      for (const sql of [
        `INSERT INTO "User" (id, name, email, password, cabinetUserId) VALUES ('u', 'Анна', 'a@test.invalid', '-', 1001)`,
        `INSERT INTO "Profile" (id, userId) VALUES ('p', 'u')`,
        `INSERT INTO "Resume" (id, profileId, title, createdAt, updatedAt, reviewData) VALUES ('r', 'p', 'QA', '2026-12-01 10:00:00', '2026-12-02 10:00:00', '{"score":7}')`,
        `INSERT INTO "Resume" (id, profileId, title, createdAt, updatedAt) VALUES ('r2', 'p', 'Dev', '2026-12-03 10:00:00', '2026-12-03 10:00:00')`,
        `INSERT INTO "ContactInfo" (id, resumeId, firstName, lastName, headline, email, phone, updatedAt) VALUES ('ci', 'r', 'Анна', 'Коваль', 'QA', 'a@test.invalid', '+380000000000', '2026-12-01 10:00:00')`,
        `INSERT INTO "ResumeSection" (id, resumeId, sectionTitle, sectionType) VALUES ('rs', 'r', 'Languages', 'language')`,
        `INSERT INTO "ResumeLanguage" (id, name, level, resumeSectionId, updatedAt) VALUES ('l', 'English', 'B2', 'rs', '2026-12-01 10:00:00')`,
      ])
        await db.$executeRawUnsafe(sql);
    });
    const snapshot = (db: PrismaClient) => Promise.all(SNAPSHOT.map((q) => db.$queryRawUnsafe<Record<string, unknown>[]>(q)));
    const before = await withDb(url, snapshot);
    expect(before.every((rows) => rows.length > 0)).toBe(true);

    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      expect(await snapshot(db)).toEqual(before);
      const resumes = await db.resume.findMany({ select: { id: true, exportSettings: true }, orderBy: { id: "asc" } });
      expect(resumes).toEqual([
        { id: "r", exportSettings: null },
        { id: "r2", exportSettings: null },
      ]);

      const look = JSON.stringify({ template: "harvard", font: "tinos", fontSize: 10.5 });
      await db.resume.update({ where: { id: "r" }, data: { exportSettings: look } });
      expect((await db.resume.findUniqueOrThrow({ where: { id: "r" } })).exportSettings).toBe(look);
      expect((await db.resume.findUniqueOrThrow({ where: { id: "r2" } })).exportSettings).toBeNull();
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
