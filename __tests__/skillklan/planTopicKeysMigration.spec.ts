// @vitest-environment node
// Requirement — owner 2026-12-10, D192–D200 (a test after every closed topic, the
// question bank per topic), and the rule for migrations (a schema change never loses data):
//   · every topic of a plan issued before this release gets the same stable key a new
//     copy gets from the template (track + module + topic → key);
//   · nothing else changes: ids, titles, ticks, doneAt, notes stay; only topics get a key;
//   · a plan of another track (not one of the four templates) is left as it is;
//   · a topic of the four tracks that matches no template topic stops the migration,
//     and it changes nothing (no half-keyed plans);
//   · a key is unique in its plan (a topic test finds its topic by plan + key);
//   · no drift between the migrations and schema.prisma.
// Real migration history, real Prisma CLI, plans stored the way assignPlan stored them.
import fs from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";
import { getPlanTemplate, PlanNode } from "@/skillklan/plans/template";

const ROOT = path.resolve(__dirname, "../..");
const PRISMA_DIR = path.join(ROOT, "prisma");
const THIS = "20261210200000_plan_topic_keys";
// The newest migration on main before this one: what production runs now.
const LAST_BEFORE = "20261210180000_claude_connector";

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

const q = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);

// Stores a template the way assignPlan did before this release: no key column yet.
async function issueOld(db: PrismaClient, planId: string, userId: string, track: string, title: string, nodes: PlanNode[]) {
  await db.$executeRawUnsafe(`INSERT INTO "Plan" (id, userId, track, title) VALUES (${q(planId)}, ${q(userId)}, ${q(track)}, ${q(title)})`);
  const walk = async (list: PlanNode[], parentId: string | null) => {
    for (const [position, n] of list.entries()) {
      const id = randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO "PlanItem" (id, planId, parentId, kind, title, position, materialUrl) VALUES (${q(id)}, ${q(planId)}, ${q(parentId)}, ${q(n.kind)}, ${q(n.title)}, ${position}, ${q(n.materialUrl ?? null)})`,
      );
      await walk(n.children ?? [], id);
    }
  };
  await walk(nodes, null);
}

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-topic-keys-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

async function oldDb(name: string): Promise<string> {
  const url = `file:${path.join(dir, `${name}.db`)}`;
  prisma(["migrate", "deploy", "--schema", stageMigrations(path.join(dir, `before-${name}`), (n) => n <= LAST_BEFORE)], url);
  await withDb(url, async (db) => {
    for (const id of ["anna", "bohdan"])
      await db.$executeRawUnsafe(`INSERT INTO "User" (id, name, email, password) VALUES (${q(id)}, ${q(id)}, ${q(`${id}@test.invalid`)}, '-')`);
  });
  return url;
}

describe("plan topic keys migration", () => {
  it("comes right after LAST_BEFORE", () => {
    const names = fs
      .readdirSync(path.join(PRISMA_DIR, "migrations"))
      .filter((n) => fs.statSync(path.join(PRISMA_DIR, "migrations", n)).isDirectory())
      .sort();
    expect(names[names.indexOf(THIS) - 1]).toBe(LAST_BEFORE);
  });

  it("gives every topic of the issued plans its template key and changes nothing else", async () => {
    const url = await oldDb("upgrade");
    const tracks = ["manual", "java", "javascript", "python"] as const;
    await withDb(url, async (db) => {
      for (const track of tracks) {
        const t = getPlanTemplate(track)!;
        await issueOld(db, `p-${track}`, track === "manual" ? "anna" : "bohdan", track, t.title, t.children);
      }
      // a plan of a track that is not one of the templates
      await db.$executeRawUnsafe(`INSERT INTO "Plan" (id, userId, track, title) VALUES ('p-other', 'anna', 'go', 'Go')`);
      await db.$executeRawUnsafe(`INSERT INTO "PlanItem" (id, planId, kind, title, position) VALUES ('m-go', 'p-other', 'module', 'Модуль 1', 0)`);
      await db.$executeRawUnsafe(`INSERT INTO "PlanItem" (id, planId, parentId, kind, title, position) VALUES ('t-go', 'p-other', 'm-go', 'topic', 'Тема 1: SDLC, STLC, Agile, Scrum', 0)`);
      // progress the student made before the upgrade
      await db.$executeRawUnsafe(`UPDATE "PlanItem" SET done = 1, doneAt = '2026-12-01 10:00:00', note = 'розібралась' WHERE planId = 'p-manual' AND kind = 'item'`);
    });
    const cols = "id, planId, parentId, kind, title, position, materialUrl, done, doneAt, note";
    const before = await withDb(url, (db) => db.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT ${cols} FROM "PlanItem" ORDER BY id`));

    prisma(["migrate", "deploy"], url);

    await withDb(url, async (db) => {
      expect(await db.$queryRawUnsafe(`SELECT ${cols} FROM "PlanItem" ORDER BY id`)).toEqual(before);
      for (const track of tracks) {
        const t = getPlanTemplate(track)!;
        const expected = t.children.flatMap((m) => m.children!.map((c) => `${m.title} / ${c.title} → ${c.key}`));
        const rows = await db.$queryRawUnsafe<{ module: string; topic: string; key: string | null }[]>(
          `SELECT m.title AS module, t.title AS topic, t.templateKey AS key FROM "PlanItem" t JOIN "PlanItem" m ON m.id = t.parentId
           WHERE t.planId = 'p-${track}' AND t.kind = 'topic' ORDER BY m.position, t.position`,
        );
        expect(rows.map((r) => `${r.module} / ${r.topic} → ${r.key}`)).toEqual(expected);
      }
      expect(await db.planItem.count({ where: { kind: { not: "topic" }, templateKey: { not: null } } })).toBe(0);
      expect((await db.planItem.findUniqueOrThrow({ where: { id: "t-go" } })).templateKey).toBeNull();
      expect(await db.plan.count()).toBe(5);
      // a topic test finds its topic by (plan, key): one topic per key in a plan
      const topic = await db.planItem.findFirstOrThrow({ where: { planId: "p-manual", templateKey: "sdlc-stlc-agile" } });
      await expect(
        db.planItem.create({ data: { planId: "p-manual", parentId: topic.parentId, kind: "topic", title: "Дубль", position: 99, templateKey: "sdlc-stlc-agile" } }),
      ).rejects.toThrow(/Unique constraint/);
      // the paired case: the same key in another plan and keyless rows in the same plan are fine
      await db.planItem.create({ data: { planId: "p-other", parentId: "m-go", kind: "topic", title: "Ще", position: 1, templateKey: "sdlc-stlc-agile" } });
      await db.planItem.create({ data: { planId: "p-manual", parentId: topic.id, kind: "item", title: "Без ключа", position: 99 } });
    });
  }, 180_000);

  it("a topic that matches no template topic stops the migration, and nothing changes", async () => {
    const url = await oldDb("guard");
    const manual = getPlanTemplate("manual")!;
    await withDb(url, async (db) => {
      await issueOld(db, "p-manual", "anna", "manual", manual.title, manual.children);
      await db.$executeRawUnsafe(`UPDATE "PlanItem" SET title = 'Тема 1: Стара назва' WHERE planId = 'p-manual' AND kind = 'topic' AND position = 0 AND parentId = (SELECT id FROM "PlanItem" WHERE planId = 'p-manual' AND kind = 'module' AND position = 0)`);
    });

    expect(() => prisma(["migrate", "deploy"], url)).toThrow();

    await withDb(url, async (db) => {
      const columns = await db.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("PlanItem")`);
      expect(columns.map((c) => c.name)).not.toContain("templateKey");
      // the control: the column the migration adds is the one checked above
      expect(columns.map((c) => c.name)).toContain("materialUrl");
    });
  }, 180_000);

  it("the migrations and schema.prisma describe the same database (no drift)", () => {
    const url = `file:${path.join(dir, "drift.db")}`;
    prisma(["migrate", "deploy"], url);
    expect(() =>
      prisma(["migrate", "diff", "--from-url", url, "--to-schema-datamodel", path.join(PRISMA_DIR, "schema.prisma"), "--exit-code"], url),
    ).not.toThrow();
  }, 120_000);
});
