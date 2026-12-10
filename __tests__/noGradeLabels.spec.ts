import { describe, expect, it } from "vitest";
import { RESUME_CATALOG } from "@/models/resumeCatalog.model";
import { RESUME_LAYOUT_LABELS } from "@/models/resumeExport.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import en from "@/i18n/messages/en/profile.json";
import uk from "@/i18n/messages/uk/profile.json";

// D178 (2026-12-10): no grade words — junior, middle, senior — anywhere a
// student sees in the resume builder: template names, the sample every
// template is drawn on, the builder's own texts. Students apply for middle
// roles, so the sample reads like one, without naming the level.
// JavaScript's \b sees only ASCII letters, so the Ukrainian stems carry no
// \b and catch every form: «джун», «для джунів» (code review of R7).
const GRADE =
  /\b(junior|middle|mid-level|senior|trainee|intern|entry[- ]level)\b|джуніор|джун|мідл|сеньйор|сіньйор|стажер|початківець/i;

describe("no grade words in the resume builder (D178)", () => {
  it.each(RESUME_CATALOG.map((t) => [t.id, t.name.en, t.name.uk]))(
    "template %s is named without a grade",
    (_id, nameEn, nameUk) => {
      expect(nameEn).not.toMatch(GRADE);
      expect(nameUk).not.toMatch(GRADE);
    },
  );

  it("the export file names carry no grade", () => {
    for (const label of Object.values(RESUME_LAYOUT_LABELS)) expect(label).not.toMatch(GRADE);
  });

  it("the sample resume names no grade", () => {
    expect(JSON.stringify(SAMPLE_RESUME)).not.toMatch(GRADE);
  });

  it("the sample reads like a middle candidate: years of work in the role itself", () => {
    const exp = SAMPLE_RESUME.ResumeSections!.find((s) => s.workExperiences?.length)!.workExperiences!;
    const inRole = exp.filter((e) => /QA/.test(e.jobTitle.label));
    const months = inRole.reduce((sum, e) => {
      const end = e.endDate ? new Date(e.endDate) : new Date("2026-12-01");
      const start = new Date(e.startDate);
      return sum + (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
    }, 0);
    expect(months).toBeGreaterThanOrEqual(30);
  });

  it("the builder's texts name no grade", () => {
    const texts = (o: unknown): string[] =>
      typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(texts) : [];
    for (const t of [...texts(en), ...texts(uk)]) expect(t).not.toMatch(GRADE);
  });
});

it("the check itself catches the Ukrainian grade words in any form", () => {
  for (const w of ["джун", "для джунів", "Джуніор QA", "мідл-розробник", "стажер"]) expect(w).toMatch(GRADE);
  for (const w of ["початковий", "мідь", "Junction"]) expect(w).not.toMatch(GRADE);
});
