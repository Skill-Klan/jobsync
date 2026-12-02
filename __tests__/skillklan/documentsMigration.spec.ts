// @vitest-environment node
// Requirement — owner 2026-12-02, D119–D126 (shared documents):
//   · a document belongs to one student, by cabinet id (D123) — a mentor may
//     start one for a student who never signed in here, so no account is needed;
//   · it lists the mentors it is attached to (D125, D126): one mentor once per
//     document, two mentors of one student both fit;
//   · deleting a person's account here does not take their documents — they stay
//     for the admin after exclusion (D124, an exception to D14);
//   · deleting a document takes its mentor rows, and nobody else's;
//   · a new document has no text yet (state is null);
//   · the migration changes no existing data: people stay, the tables start empty.
// Real migration history, real Prisma CLI; no drift with schema.prisma.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
// The newest migration on main before the documents: what production runs now.
const LAST_BEFORE = "20261120130000_recording_transcripts";

function prisma(args: string[], url: string): string {
  return execFileSync("npx", ["prisma", ...args], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  }).toString();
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-documents-"));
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

describe("shared documents migration", () => {
  it("is the newest migration, and LAST_BEFORE is the one before it", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    const at = names.indexOf("20261202120000_shared_documents");
    expect(at).toBeGreaterThan(0);
    expect(names[at - 1]).toBe(LAST_BEFORE);
  });

  it("upgrade: people stay, the document tables start empty", async () => {
    const url = `file:${path.join(dir, "upgrade.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before"), (n) => n <= LAST_BEFORE)], url);
    await withDb(url, async (db) => {
      await db.$executeRawUnsafe(
        `INSERT INTO "User" (id, name, email, password, cabinetUserId) VALUES ('u1', 'Студент', 'cabinet-7@users.jobs.skillklan.invalid', '-', 7)`,
      );
    });

    prisma(["migrate", "deploy"], url);

    await withDb(url, async (db) => {
      expect((await db.user.findMany({ select: { id: true } })).map((u) => u.id)).toEqual(["u1"]);
      expect(await db.sharedDocument.count()).toBe(0);
      expect(await db.sharedDocumentMentor.count()).toBe(0);
    });
  }, 120_000);

  it("the migrations and schema.prisma describe the same database (no drift)", () => {
    const url = `file:${path.join(dir, "drift.db")}`;
    prisma(["migrate", "deploy"], url);
    // --exit-code: 0 — no difference, 2 — a difference (execFileSync throws).
    expect(() =>
      prisma(["migrate", "diff", "--from-url", url, "--to-schema-datamodel", path.join(PRISMA_DIR, "schema.prisma"), "--exit-code"], url),
    ).not.toThrow();
  }, 120_000);

  it("a document of a student with no account here; one mentor once, two mentors fit; no text yet", async () => {
    const url = `file:${path.join(dir, "rows.db")}`;
    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      const doc = await db.sharedDocument.create({
        data: { title: "Вимоги", studentCabinetId: 1001, createdByCabinetId: 1010, mentors: { create: { mentorCabinetId: 1010 } } },
      });
      expect(doc.state).toBeNull();
      await expect(db.sharedDocumentMentor.create({ data: { documentId: doc.id, mentorCabinetId: 1010 } })).rejects.toThrow(
        /Unique constraint/,
      );
      await db.sharedDocumentMentor.create({ data: { documentId: doc.id, mentorCabinetId: 1011 } });
      expect(await db.sharedDocumentMentor.count({ where: { documentId: doc.id } })).toBe(2);
    });
  }, 120_000);

  it("deleting the student's account keeps their documents (D124); deleting a document takes only its mentor rows", async () => {
    const url = `file:${path.join(dir, "delete.db")}`;
    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      await db.user.create({ data: { id: "s", name: "Студент", email: "s@test.invalid", password: "-", cabinetUserId: 1001 } });
      const mine = await db.sharedDocument.create({
        data: { title: "Моє", studentCabinetId: 1001, createdByCabinetId: 1010, mentors: { create: { mentorCabinetId: 1010 } } },
      });
      const other = await db.sharedDocument.create({
        data: { title: "Інше", studentCabinetId: 1002, createdByCabinetId: 1010, mentors: { create: { mentorCabinetId: 1010 } } },
      });

      await db.user.delete({ where: { id: "s" } });
      expect(await db.sharedDocument.count({ where: { studentCabinetId: 1001 } })).toBe(1);

      await db.sharedDocument.delete({ where: { id: mine.id } });
      expect(await db.sharedDocumentMentor.count({ where: { documentId: mine.id } })).toBe(0);
      expect(await db.sharedDocumentMentor.count({ where: { documentId: other.id } })).toBe(1);
    });
  }, 120_000);
});
