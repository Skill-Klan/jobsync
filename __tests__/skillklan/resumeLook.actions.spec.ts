// @vitest-environment node
// Requirement — owner 2026-12-09 («Так, R2»): a resume keeps its own PDF look
// (template, font, sizes, margins), behind the «Шаблони резюме» switch (D171):
//   · switched off, saving the look refuses and writes nothing; on, it is kept;
//   · a student keeps a look only on their own resume;
//   · what is kept is a valid look — the same rule the page reads with: an
//     unknown key is dropped, a number out of range is pulled into range, an
//     unknown template falls back to Simple;
//   · a copy of the resume has the same look.
// Real migrations on a real SQLite file; the switch is the real FeatureToggle row.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import type { PrismaClient } from "@prisma/client";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";

vi.mock("@/utils/user.utils", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ROOT = path.resolve(__dirname, "../..");
let dir: string;
let db: PrismaClient;
let save: typeof import("@/actions/profile/resumeLook").saveResumeExportSettings;
let copyResume: typeof import("@/actions/profile/resumeCopy").copyResume;
let getCurrentUser: ReturnType<typeof vi.fn>;

async function setSwitch(on: boolean) {
  await db.featureToggle.deleteMany();
  await db.featureToggle.create({ data: { key: "resumeTemplates", enabled: on } });
}
const kept = async (id: string) => {
  const raw = (await db.resume.findUniqueOrThrow({ where: { id } })).exportSettings;
  return raw === null ? null : JSON.parse(raw);
};

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-r2-look-"));
  const url = `file:${path.join(dir, "r2.db")}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: ROOT, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  process.env.DATABASE_URL = url;
  (globalThis as any).prismaGlobal = undefined;
  db = (await import("@/lib/db")).default;
  ({ saveResumeExportSettings: save } = await import("@/actions/profile/resumeLook"));
  ({ copyResume } = await import("@/actions/profile/resumeCopy"));
  getCurrentUser = (await import("@/utils/user.utils")).getCurrentUser as any;
  for (const id of ["anna", "boris"]) {
    await db.user.create({ data: { id, name: id, email: `${id}@test.invalid`, password: "-" } });
    await db.profile.create({ data: { id: `p-${id}`, userId: id } });
    await db.resume.create({ data: { id: `r-${id}`, profileId: `p-${id}`, title: "QA" } });
  }
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.resume.updateMany({ data: { exportSettings: null } });
  await setSwitch(true);
  getCurrentUser.mockResolvedValue({ id: "anna" });
});

const harvard = { ...RESUME_TEMPLATE_DEFAULTS.harvard, fontSize: 11 };

it("switch off: refuses and keeps nothing; on: keeps the look", async () => {
  await setSwitch(false);
  expect((await save("r-anna", harvard)).success).toBe(false);
  expect(await kept("r-anna")).toBeNull();

  await setSwitch(true);
  expect((await save("r-anna", harvard)).success).toBe(true);
  expect(await kept("r-anna")).toEqual(harvard);
});

it("refuses another person's resume and leaves it as it was", async () => {
  expect((await save("r-boris", harvard)).success).toBe(false);
  expect(await kept("r-boris")).toBeNull();
});

it("keeps only a valid look", async () => {
  await save("r-anna", { ...harvard, fontSize: 500, zoom: 3, __proto__x: 1 });
  const look = await kept("r-anna");
  expect(Object.keys(look).sort()).toEqual(Object.keys(RESUME_TEMPLATE_DEFAULTS.harvard).sort());
  expect(look.fontSize).toBeLessThan(500);
  expect(look.template).toBe("harvard");

  await save("r-anna", { template: "no-such-template", font: "comic" });
  expect(await kept("r-anna")).toEqual(RESUME_TEMPLATE_DEFAULTS.simple);
});

it("a copy of the resume has the same look", async () => {
  await save("r-anna", harvard);
  const copied = await copyResume("r-anna", "QA copy");
  expect(copied.success).toBe(true);
  expect(await kept(copied.data.id)).toEqual(harvard);
});
