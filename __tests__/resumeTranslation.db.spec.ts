// @vitest-environment node
// Requirement — resume builder R7 (D176, D177, D179, owner 2026-12-10): one
// resume, two languages. «+ English» on a Ukrainian resume (and «+ Українська»
// on an English one) makes its version in the other language:
//   - every entry is there for the person to translate, the same look;
//   - the section titles the builder suggested come translated, a title the
//     person wrote stays as written;
//   - the two are linked, one version per resume: asking again opens the one
//     there is, and a version gets no version of its own (two languages);
//   - deleting the original leaves the version as a resume of its own;
//   - a resume on its own may change its language, one of a pair may not;
//   - nobody reaches another person's resume.
// Run on a real SQLite database built by the migrations, as in production.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { PrismaClient } from "@prisma/client";
import { changeLanguage, makeTranslation } from "@/actions/profile/resumeTranslation";

const ROOT = path.resolve(__dirname, "..");
let dir: string;
let db: PrismaClient;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobsync-resume-lang-"));
  const url = `file:${path.join(dir, "t.db")}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
  db = new PrismaClient({ datasources: { db: { url } } });
}, 120_000);

afterAll(async () => {
  await db?.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

let n = 0;
async function person() {
  n += 1;
  const user = await db.user.create({ data: { name: `P${n}`, email: `p${n}@test.invalid`, password: "x" } });
  const profile = await db.profile.create({ data: { userId: user.id } });
  return { user, profile };
}

async function ukrainianResume(userId: string, profileId: string) {
  const jobTitle = await db.jobTitle.create({ data: { label: "QA-інженер", value: `qa-${n}`, createdBy: userId } });
  const company = await db.company.create({ data: { label: "Приклад", value: `pryklad-${n}`, createdBy: userId } });
  const location = await db.location.create({ data: { label: "Київ", value: `kyiv-${n}`, createdBy: userId } });
  return db.resume.create({
    data: {
      profileId,
      title: "Резюме QA",
      language: "uk",
      exportSettings: '{"template":"harvard"}',
      ContactInfo: {
        create: { firstName: "Олена", lastName: "Коваль", headline: "QA-інженер", email: "o@test.invalid", phone: "+380000000000" },
      },
      ResumeSections: {
        create: [
          { sectionTitle: "Про себе", sectionType: "summary", summary: { create: { content: "<p>Три роки тестую вебзастосунки.</p>" } } },
          {
            sectionTitle: "Досвід роботи",
            sectionType: "experience",
            workExperiences: {
              create: [{ companyId: company.id, jobTitleId: jobTitle.id, locationId: location.id, startDate: new Date("2024-02-01"), description: "<ul><li>300 тест-кейсів</li></ul>" }],
            },
          },
          { sectionTitle: "Мови", sectionType: "language", languages: { create: [{ name: "Англійська", level: "B2" }] } },
          { sectionTitle: "Мої хобі", sectionType: "other" },
        ],
      },
    },
  });
}

it("makes the English version: every entry, translated section titles, the same look, linked", async () => {
  const { user, profile } = await person();
  const ua = await ukrainianResume(user.id, profile.id);

  const made = await makeTranslation(db, user.id, ua.id);
  expect(made).toMatchObject({ language: "en", created: true });

  const en = await db.resume.findUniqueOrThrow({
    where: { id: made.id },
    include: { ContactInfo: true, ResumeSections: { include: { summary: true, workExperiences: true, languages: true } } },
  });
  expect(en.language).toBe("en");
  expect(en.translationOfId).toBe(ua.id);
  expect(en.title).toBe("Резюме QA (EN)");
  expect(en.exportSettings).toBe('{"template":"harvard"}');
  expect(en.profileId).toBe(profile.id);
  expect(en.ContactInfo?.firstName).toBe("Олена");
  expect(en.ResumeSections.map((s) => s.sectionTitle).sort()).toEqual(
    ["Summary", "Experience", "Languages", "Мої хобі"].sort(),
  );
  const exp = en.ResumeSections.find((s) => s.sectionType === "experience")!;
  expect(exp.workExperiences).toHaveLength(1);
  expect(exp.workExperiences[0].description).toBe("<ul><li>300 тест-кейсів</li></ul>");
  expect(en.ResumeSections.find((s) => s.sectionType === "summary")!.summary?.content).toBe("<p>Три роки тестую вебзастосунки.</p>");
  expect(en.ResumeSections.find((s) => s.sectionType === "language")!.languages[0]).toMatchObject({ name: "Англійська", level: "B2" });

  // The original is untouched.
  const uaAfter = await db.resume.findUniqueOrThrow({ where: { id: ua.id }, include: { ResumeSections: true } });
  expect(uaAfter.language).toBe("uk");
  expect(uaAfter.ResumeSections.map((s) => s.sectionTitle).sort()).toEqual(["Досвід роботи", "Мови", "Мої хобі", "Про себе"]);
});

it("makes a Ukrainian version of an English resume (one made before languages)", async () => {
  const { user, profile } = await person();
  const en = await db.resume.create({
    data: { profileId: profile.id, title: "QA resume", ResumeSections: { create: [{ sectionTitle: "Work Experience", sectionType: "experience" }] } },
  });
  const made = await makeTranslation(db, user.id, en.id);
  const ua = await db.resume.findUniqueOrThrow({ where: { id: made.id }, include: { ResumeSections: true } });
  expect(ua.language).toBe("uk");
  expect(ua.title).toBe("QA resume (UA)");
  expect(ua.ResumeSections[0].sectionTitle).toBe("Досвід роботи");
});

it("keeps one version per resume, and no version of a version", async () => {
  const { user, profile } = await person();
  const ua = await ukrainianResume(user.id, profile.id);
  const first = await makeTranslation(db, user.id, ua.id);
  const again = await makeTranslation(db, user.id, ua.id);
  expect(again).toEqual({ id: first.id, language: "en", created: false });
  await expect(makeTranslation(db, user.id, first.id)).rejects.toMatchObject({ code: "isTranslation" });
  expect(await db.resume.count({ where: { profileId: profile.id } })).toBe(2);
});

it("leaves the version a resume of its own when the original is deleted", async () => {
  const { user, profile } = await person();
  // An original with nothing in it: the row itself is what goes.
  const ua = await db.resume.create({ data: { profileId: profile.id, title: "Порожнє", language: "uk" } });
  const made = await makeTranslation(db, user.id, ua.id);
  await db.resume.delete({ where: { id: ua.id } });
  const en = await db.resume.findUniqueOrThrow({ where: { id: made.id } });
  expect(en.translationOfId).toBeNull();
  expect(en.language).toBe("en");
});

it("changes the language of a resume on its own, not of one in a pair", async () => {
  const { user, profile } = await person();
  const solo = await db.resume.create({ data: { profileId: profile.id, title: "Solo" } });
  await changeLanguage(db, user.id, solo.id, "uk");
  expect((await db.resume.findUniqueOrThrow({ where: { id: solo.id } })).language).toBe("uk");

  const ua = await ukrainianResume(user.id, profile.id);
  const made = await makeTranslation(db, user.id, ua.id);
  await expect(changeLanguage(db, user.id, ua.id, "en")).rejects.toMatchObject({ code: "hasTranslation" });
  await expect(changeLanguage(db, user.id, made.id, "uk")).rejects.toMatchObject({ code: "isTranslation" });
});

it("reaches no other person's resume", async () => {
  const owner = await person();
  const ua = await ukrainianResume(owner.user.id, owner.profile.id);
  const other = await person();
  await expect(makeTranslation(db, other.user.id, ua.id)).rejects.toMatchObject({ code: "notFound" });
  await expect(changeLanguage(db, other.user.id, ua.id, "en")).rejects.toMatchObject({ code: "notFound" });
  expect(await db.resume.count({ where: { profileId: owner.profile.id } })).toBe(1);
});
