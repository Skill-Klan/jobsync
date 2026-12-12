// @vitest-environment node
// Requirement — owner 2026-12-09 («Так, R1»): a student adds projects, languages
// and volunteering to a resume. They come with the catalog templates, behind the
// «Шаблони резюме» switch (D171), and the rules for a switch and for personal data:
//   · switched off, every action that changes them refuses and writes nothing —
//     a page opened before the switch went off still has its buttons; on, the
//     same call works. It is its own key: others on and this off refuses, others
//     off and this on works;
//   · a student writes only to their own resume and their own entries: another
//     person's resume, or an entry id from another person's resume, is refused
//     and left as it was;
//   · each kind lives in one section of its kind (a second entry joins it), and the
//     section goes with its last entry, so no empty heading is left on the resume;
//   · a language level is one of A1–C2 or native;
//   · copying a resume copies them, in the same order; deleting a resume deletes them.
// Real migrations on a real SQLite file; the switch is the real FeatureToggle row.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import type { PrismaClient } from "@prisma/client";

vi.mock("@/utils/user.utils", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ROOT = path.resolve(__dirname, "../..");
let dir: string;
let db: PrismaClient;
let actions: typeof import("@/actions/profile/resumeExtras");
let copyResume: typeof import("@/actions/profile/resumeCopy").copyResume;
let deleteResumeById: typeof import("@/actions/profile/resume").deleteResumeById;
let getCurrentUser: ReturnType<typeof vi.fn>;

const ALL_KEYS = ["automations", "tasks", "activities", "library", "catalog", "plans", "documents", "questions", "transcripts", "ai", "coverLetters", "contacts"];

async function setSwitch(on: boolean, othersOn?: boolean) {
  await db.featureToggle.deleteMany();
  await db.featureToggle.create({ data: { key: "resumeTemplates", enabled: on } });
  if (othersOn !== undefined) {
    await db.featureToggle.createMany({ data: ALL_KEYS.map((key) => ({ key, enabled: othersOn })) });
  }
}

const as = (userId: string) => getCurrentUser.mockResolvedValue({ id: userId });
const counts = async () => ({
  projects: await db.resumeProject.count(),
  languages: await db.resumeLanguage.count(),
  volunteering: await db.resumeVolunteering.count(),
  sections: await db.resumeSection.count(),
});

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-r1-actions-"));
  const url = `file:${path.join(dir, "r1.db")}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: ROOT, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  // The app's own client (src/lib/db) reads DATABASE_URL when first imported.
  process.env.DATABASE_URL = url;
  (globalThis as any).prismaGlobal = undefined;
  db = (await import("@/lib/db")).default;
  actions = await import("@/actions/profile/resumeExtras");
  ({ copyResume } = await import("@/actions/profile/resumeCopy"));
  ({ deleteResumeById } = await import("@/actions/profile/resume"));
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
  await db.resumeProject.deleteMany();
  await db.resumeLanguage.deleteMany();
  await db.resumeVolunteering.deleteMany();
  await db.resumeSection.deleteMany();
  await setSwitch(true);
  as("anna");
});

const project = (patch: Record<string, unknown> = {}) => ({ resumeId: "r-anna", name: "Bookstore API tests", ...patch });
const language = (patch: Record<string, unknown> = {}) => ({ resumeId: "r-anna", name: "English", level: "B2", ...patch });
const volunteering = (patch: Record<string, unknown> = {}) => ({
  resumeId: "r-anna",
  organization: "Kyiv Food Bank",
  role: "Coordinator",
  startDate: new Date("2024-05-01"),
  ...patch,
});

describe("the «Шаблони резюме» switch", () => {
  it("off: all four actions refuse and nothing is written", async () => {
    const seeded = await actions.saveResumeLanguage(language());
    expect(seeded.success).toBe(true);
    const before = await counts();
    const id = (await db.resumeLanguage.findFirstOrThrow()).id;

    await setSwitch(false);
    for (const result of [
      await actions.saveResumeProject(project()),
      await actions.saveResumeLanguage(language({ name: "German" })),
      await actions.saveResumeVolunteering(volunteering()),
      await actions.saveResumeLanguage(language({ id, level: "C1" })),
      await actions.deleteResumeEntry("language", id),
    ]) {
      expect(result.success).toBe(false);
    }
    expect(await counts()).toEqual(before);
    expect((await db.resumeLanguage.findUniqueOrThrow({ where: { id } })).level).toBe("B2");
  });

  it("on: the same calls work", async () => {
    expect((await actions.saveResumeProject(project())).success).toBe(true);
    expect((await actions.saveResumeLanguage(language())).success).toBe(true);
    expect((await actions.saveResumeVolunteering(volunteering())).success).toBe(true);
    expect(await counts()).toEqual({ projects: 1, languages: 1, volunteering: 1, sections: 3 });
  });

  it("is its own key: every other switch on and this one off refuses", async () => {
    await setSwitch(false, true);
    expect((await actions.saveResumeProject(project())).success).toBe(false);
    expect((await counts()).projects).toBe(0);
  });

  it("is its own key: every other switch off and this one on works", async () => {
    await setSwitch(true, false);
    expect((await actions.saveResumeProject(project())).success).toBe(true);
  });
});

describe("only one's own resume and entries", () => {
  it("refuses to write to another person's resume", async () => {
    for (const result of [
      await actions.saveResumeProject(project({ resumeId: "r-boris" })),
      await actions.saveResumeLanguage(language({ resumeId: "r-boris" })),
      await actions.saveResumeVolunteering(volunteering({ resumeId: "r-boris" })),
    ]) {
      expect(result.success).toBe(false);
    }
    expect(await counts()).toEqual({ projects: 0, languages: 0, volunteering: 0, sections: 0 });
  });

  it("refuses to change or delete another person's entry, even through one's own resume", async () => {
    as("boris");
    await actions.saveResumeProject(project({ resumeId: "r-boris", name: "Boris's project" }));
    const theirs = await db.resumeProject.findFirstOrThrow();

    as("anna");
    expect((await actions.saveResumeProject(project({ id: theirs.id, name: "Taken" }))).success).toBe(false);
    expect((await actions.deleteResumeEntry("project", theirs.id)).success).toBe(false);
    expect((await db.resumeProject.findUniqueOrThrow({ where: { id: theirs.id } })).name).toBe("Boris's project");
  });
});

describe("sections", () => {
  it("a second entry joins the section of its kind", async () => {
    await actions.saveResumeLanguage(language());
    await actions.saveResumeLanguage(language({ name: "Ukrainian", level: "native" }));
    const sections = await db.resumeSection.findMany({ where: { resumeId: "r-anna", sectionType: "language" } });
    expect(sections).toHaveLength(1);
    expect(sections[0].sectionTitle).toBe("Languages");
    expect(await db.resumeLanguage.count({ where: { resumeSectionId: sections[0].id } })).toBe(2);
  });

  it("the section goes with its last entry, not before", async () => {
    await actions.saveResumeProject(project());
    await actions.saveResumeProject(project({ name: "Second" }));
    const [first, second] = await db.resumeProject.findMany({ orderBy: { createdAt: "asc" } });

    expect((await actions.deleteResumeEntry("project", first.id)).success).toBe(true);
    expect(await db.resumeSection.count({ where: { sectionType: "project" } })).toBe(1);
    expect((await actions.deleteResumeEntry("project", second.id)).success).toBe(true);
    expect(await db.resumeSection.count({ where: { sectionType: "project" } })).toBe(0);
  });

  it("an edit changes the entry, not adds one", async () => {
    await actions.saveResumeVolunteering(volunteering());
    const v = await db.resumeVolunteering.findFirstOrThrow();
    await actions.saveResumeVolunteering(volunteering({ id: v.id, role: "Driver", endDate: new Date("2025-01-01") }));
    const all = await db.resumeVolunteering.findMany();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ role: "Driver", endDate: new Date("2025-01-01") });
  });

  it.each(["B3", "fluent", ""])("refuses the language level %j", async (level) => {
    expect((await actions.saveResumeLanguage(language({ level }))).success).toBe(false);
    expect(await db.resumeLanguage.count()).toBe(0);
  });
});

describe("copy and delete of a resume", () => {
  it("a copy has the same projects, languages and volunteering, in order", async () => {
    await actions.saveResumeLanguage(language({ name: "Ukrainian", level: "native" }));
    await new Promise((r) => setTimeout(r, 5));
    await actions.saveResumeLanguage(language({ name: "English", level: "B2" }));
    await actions.saveResumeProject(project({ role: "Author", url: "https://example.com/p" }));
    await actions.saveResumeVolunteering(volunteering({ description: "Weekly deliveries" }));

    const copied = await copyResume("r-anna", "QA copy");
    expect(copied.success).toBe(true);
    const copy = await db.resume.findUniqueOrThrow({
      where: { id: copied.data.id },
      include: {
        ResumeSections: {
          include: {
            projects: true,
            languages: { orderBy: { createdAt: "asc" } },
            volunteering: true,
          },
        },
      },
    });
    const of = (type: string) => copy.ResumeSections.find((s) => s.sectionType === type)!;
    expect(of("language").languages.map((l) => `${l.name} ${l.level}`)).toEqual(["Ukrainian native", "English B2"]);
    expect(of("project").projects).toMatchObject([{ name: "Bookstore API tests", role: "Author", url: "https://example.com/p" }]);
    expect(of("volunteering").volunteering).toMatchObject([{ organization: "Kyiv Food Bank", description: "Weekly deliveries" }]);
    // the original keeps its own
    expect(await db.resumeLanguage.count()).toBe(4);
  });

  it("deleting a resume deletes them; another resume keeps its own", async () => {
    await actions.saveResumeProject(project());
    as("boris");
    await actions.saveResumeProject(project({ resumeId: "r-boris" }));
    as("anna");
    await db.resume.create({ data: { id: "r-anna-2", profileId: "p-anna", title: "Spare" } });
    await actions.saveResumeLanguage(language({ resumeId: "r-anna-2" }));

    expect((await deleteResumeById("r-anna-2")).success).toBe(true);
    expect(await db.resumeLanguage.count()).toBe(0);
    expect(await db.resumeProject.count()).toBe(2);
  });
});
