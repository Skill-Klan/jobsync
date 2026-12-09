// @vitest-environment node
// Requirement — owner 2026-12-09 («Так, R1»): the resume builder's stage R1 adds three
// resume sections — projects, languages, volunteering — and the rule for migrations
// (a schema change never loses data):
//   · production has resumes with contact info, a summary and certifications: after the
//     upgrade every one of them is still there, the same;
//   · an existing resume can take a project, a language and a volunteering entry;
//   · an entry cannot hang without its section (resumeSectionId is required);
//   · no drift between the migrations and schema.prisma.
// Real migration history, real Prisma CLI.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
const THIS = "20261209120000_resume_extra_sections";
// The newest migration on main before this one: what production runs now.
const LAST_BEFORE = "20261204200000_comment_element";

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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-r1-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const SNAPSHOT = [
  `SELECT id, profileId, title, createdAt, updatedAt FROM "Resume" ORDER BY id`,
  `SELECT id, resumeId, sectionTitle, sectionType, summaryId FROM "ResumeSection" ORDER BY id`,
  `SELECT id, resumeId, firstName, lastName, headline, email, phone FROM "ContactInfo" ORDER BY id`,
  `SELECT id, content FROM "Summary" ORDER BY id`,
  `SELECT id, title, organization, issueDate, resumeSectionId FROM "LicenseOrCertification" ORDER BY id`,
];

describe("resume extra sections migration", () => {
  it("comes right after LAST_BEFORE", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    expect(names[names.indexOf(THIS) - 1]).toBe(LAST_BEFORE);
  });

  it("upgrade: every resume stays the same and takes the new sections", async () => {
    const url = `file:${path.join(dir, "upgrade.db")}`;
    prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, "before"), (n) => n <= LAST_BEFORE)], url);
    await withDb(url, async (db) => {
      for (const sql of [
        `INSERT INTO "User" (id, name, email, password, cabinetUserId) VALUES ('u', 'Анна', 'a@test.invalid', '-', 1001)`,
        `INSERT INTO "Profile" (id, userId) VALUES ('p', 'u')`,
        `INSERT INTO "Resume" (id, profileId, title, createdAt, updatedAt) VALUES ('r', 'p', 'QA', '2026-12-01 10:00:00', '2026-12-02 10:00:00')`,
        `INSERT INTO "ContactInfo" (id, resumeId, firstName, lastName, headline, email, phone, updatedAt) VALUES ('ci', 'r', 'Анна', 'Коваль', 'QA', 'a@test.invalid', '+380000000000', '2026-12-01 10:00:00')`,
        `INSERT INTO "Summary" (id, content, updatedAt) VALUES ('s', 'Про себе', '2026-12-01 10:00:00')`,
        `INSERT INTO "ResumeSection" (id, resumeId, sectionTitle, sectionType, summaryId) VALUES ('rs1', 'r', 'Summary', 'summary', 's')`,
        `INSERT INTO "ResumeSection" (id, resumeId, sectionTitle, sectionType) VALUES ('rs2', 'r', 'Certifications', 'certification')`,
        `INSERT INTO "LicenseOrCertification" (id, title, organization, issueDate, resumeSectionId) VALUES ('c', 'ISTQB', 'ISTQB', '2026-05-01 00:00:00', 'rs2')`,
      ])
        await db.$executeRawUnsafe(sql);
    });
    const snapshot = (db: PrismaClient) => Promise.all(SNAPSHOT.map((q) => db.$queryRawUnsafe<Record<string, unknown>[]>(q)));
    const before = await withDb(url, snapshot);
    expect(before.every((rows) => rows.length > 0)).toBe(true);

    prisma(["migrate", "deploy"], url);
    await withDb(url, async (db) => {
      expect(await snapshot(db)).toEqual(before);

      const projects = await db.resumeSection.create({ data: { resumeId: "r", sectionTitle: "Projects", sectionType: "project" } });
      await db.resumeProject.create({ data: { name: "Test plan", resumeSectionId: projects.id } });
      const languages = await db.resumeSection.create({ data: { resumeId: "r", sectionTitle: "Languages", sectionType: "language" } });
      await db.resumeLanguage.create({ data: { name: "English", level: "B2", resumeSectionId: languages.id } });
      const volunteering = await db.resumeSection.create({ data: { resumeId: "r", sectionTitle: "Volunteering", sectionType: "volunteering" } });
      await db.resumeVolunteering.create({ data: { organization: "Fund", role: "Tester", startDate: new Date("2025-01-01"), resumeSectionId: volunteering.id } });

      const resume = await db.resume.findUniqueOrThrow({
        where: { id: "r" },
        include: { ResumeSections: { include: { projects: true, languages: true, volunteering: true, licenseOrCertifications: true } } },
      });
      expect(resume.ResumeSections).toHaveLength(5);
      expect(resume.ResumeSections.flatMap((s) => s.projects.map((p) => p.name))).toEqual(["Test plan"]);
      expect(resume.ResumeSections.flatMap((s) => s.languages.map((l) => `${l.name} ${l.level}`))).toEqual(["English B2"]);
      expect(resume.ResumeSections.flatMap((s) => s.volunteering.map((v) => v.role))).toEqual(["Tester"]);

      // no entry without its section
      await expect(
        db.$executeRawUnsafe(`INSERT INTO "ResumeLanguage" (id, name, level, updatedAt) VALUES ('x', 'German', 'A2', '2026-12-09 10:00:00')`),
      ).rejects.toThrow();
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
