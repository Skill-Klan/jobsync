// Requirement — resume builder R2b (owner «Так, R2», 2026-12-09): the page says
// «Резюме готове на N %». What counts is what the plan marks required
// (knowledge base, «Конструктор резюме» §3): contacts — first and last name,
// desired position, email, phone; a summary; at least five skills; work
// experience or, for a student without it, projects; education. Five equal
// parts, 20 % each. Recommended parts (city, links, languages, certificates,
// volunteering) neither add nor take away.
import { resumeReadiness } from "@/lib/resumeReadiness";
import { SectionType, type Resume } from "@/models/profile.model";

const contacts = {
  firstName: "Olena",
  lastName: "Koval",
  headline: "QA Engineer",
  email: "olena@example.com",
  phone: "+380501234567",
};
const skills = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ order: i, tagId: `t${i}`, Tag: { id: `t${i}`, label: `S${i}`, value: `s${i}` } }));
const section = (sectionType: SectionType, extra: object) => ({ resumeId: "r", sectionTitle: "x", sectionType, ...extra });

const full = (): Resume =>
  ({
    id: "r",
    ContactInfo: { ...contacts },
    ResumeSections: [
      section(SectionType.SUMMARY, { summary: { content: "<p>Manual QA with two years of API testing.</p>" } }),
      section(SectionType.SKILLS, { skills: skills(5) }),
      section(SectionType.EXPERIENCE, { workExperiences: [{ id: "w1" }] }),
      section(SectionType.EDUCATION, { educations: [{ id: "e1" }] }),
    ],
  }) as unknown as Resume;

const without = (type: SectionType) => {
  const r = full();
  r.ResumeSections = r.ResumeSections!.filter((s) => s.sectionType !== type);
  return r;
};

it("an empty resume is 0 % with all five parts missing", () => {
  expect(resumeReadiness({} as Resume)).toEqual({
    percent: 0,
    missing: ["contacts", "summary", "skills", "experience", "education"],
  });
});

it("every required part filled is 100 % with nothing missing", () => {
  expect(resumeReadiness(full())).toEqual({ percent: 100, missing: [] });
});

it.each([
  [SectionType.SUMMARY, "summary"],
  [SectionType.SKILLS, "skills"],
  [SectionType.EXPERIENCE, "experience"],
  [SectionType.EDUCATION, "education"],
])("without %s one part of five is missing: 80 %%", (type, part) => {
  expect(resumeReadiness(without(type))).toEqual({ percent: 80, missing: [part] });
});

it.each(["firstName", "lastName", "headline", "email", "phone"] as const)(
  "contacts without %s are not done",
  (field) => {
    const r = full();
    r.ContactInfo = { ...contacts, [field]: "  " } as Resume["ContactInfo"];
    expect(resumeReadiness(r).missing).toEqual(["contacts"]);
  },
);

it("a summary whose editor holds only empty markup is not done", () => {
  const r = full();
  r.ResumeSections!.find((s) => s.sectionType === SectionType.SUMMARY)!.summary!.content = "<p></p><p>&nbsp;</p>";
  expect(resumeReadiness(r).missing).toEqual(["summary"]);
});

it("four skills are not enough, five are", () => {
  const r = full();
  r.ResumeSections!.find((s) => s.sectionType === SectionType.SKILLS)!.skills = skills(4) as never;
  expect(resumeReadiness(r).missing).toEqual(["skills"]);
});

it("projects stand in for work experience", () => {
  const r = without(SectionType.EXPERIENCE);
  r.ResumeSections!.push(section(SectionType.PROJECT, { projects: [{ id: "p1", name: "Bookstore API tests" }] }) as never);
  expect(resumeReadiness(r)).toEqual({ percent: 100, missing: [] });
});

it("recommended parts alone do not raise the number", () => {
  const r = {
    ResumeSections: [
      section(SectionType.LANGUAGE, { languages: [{ id: "l", name: "English", level: "B2" }] }),
      section(SectionType.CERTIFICATION, { licenseOrCertifications: [{ id: "c" }] }),
      section(SectionType.VOLUNTEERING, { volunteering: [{ id: "v" }] }),
    ],
  } as unknown as Resume;
  expect(resumeReadiness(r).percent).toBe(0);
});
