import { SectionType, type Resume, type ResumeSection } from "@/models/profile.model";
import type { InlineEditTarget } from "./ResumeInlineEditor";

// Resume builder R7 (D179): on the other-language version, the entry being
// edited shows the same entry of the original in grey, so the person
// translates with the original before their eyes. The version was copied
// entry by entry, so an entry's place among those of its kind is its pair.

const text = (html: string | null | undefined): string[] =>
  (html ?? "")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

const sections = (resume: Resume, types: SectionType[]): ResumeSection[] =>
  (resume.ResumeSections ?? []).filter((s) => types.includes(s.sectionType));

// The entry with this id among all of its kind in `resume`, and the one in
// the same place in `original`.
function pair<T extends { id?: string }>(
  resume: Resume,
  original: Resume,
  types: SectionType[],
  entries: (s: ResumeSection) => T[] | undefined,
  id: string | undefined,
): T | undefined {
  if (!id) return undefined;
  const mine = sections(resume, types).flatMap((s) => entries(s) ?? []);
  const i = mine.findIndex((e) => e.id === id);
  if (i < 0) return undefined;
  return sections(original, types).flatMap((s) => entries(s) ?? [])[i];
}

const CERT_TYPES = [SectionType.CERTIFICATION, SectionType.LICENSE, SectionType.COURSE];

export function originalLines(
  target: InlineEditTarget,
  resume: Resume,
  original: Resume,
): string[] | null {
  const out = ((): (string | null | undefined | false)[] => {
    switch (target.kind) {
      case "contact": {
        const c = original.ContactInfo;
        return c ? [[c.firstName, c.lastName].filter(Boolean).join(" "), c.headline, c.address] : [];
      }
      case "summary":
        return text(sections(original, [SectionType.SUMMARY])[0]?.summary?.content);
      case "skills":
        return (sections(original, [SectionType.SKILLS])[0]?.skills ?? [])
          .reduce<{ category: string; labels: string[] }[]>((rows, s) => {
            const category = s.category ?? "";
            const row = rows.find((r) => r.category === category);
            const label = s.Tag?.label ?? "";
            if (row) row.labels.push(label);
            else rows.push({ category, labels: [label] });
            return rows;
          }, [])
          .map((r) => (r.category ? `${r.category}: ${r.labels.join(", ")}` : r.labels.join(", ")));
      case "experience": {
        const e = pair(resume, original, [SectionType.EXPERIENCE], (s) => s.workExperiences, target.section.workExperiences?.[0]?.id);
        return e ? [[e.jobTitle?.label, e.Company?.label].filter(Boolean).join(" — "), ...text(e.description)] : [];
      }
      case "education": {
        const e = pair(resume, original, [SectionType.EDUCATION], (s) => s.educations, target.section.educations?.[0]?.id);
        return e ? [[e.degree, e.fieldOfStudy].filter(Boolean).join(", "), e.institution, ...text(e.description)] : [];
      }
      case "certification": {
        const e = pair(resume, original, CERT_TYPES, (s) => s.licenseOrCertifications, target.section.licenseOrCertifications?.[0]?.id);
        return e ? [e.title, e.organization] : [];
      }
      case "extra": {
        const { kind, entry } = target.target;
        if (kind === "project") {
          const e = pair(resume, original, [SectionType.PROJECT], (s) => s.projects, entry?.id);
          return e ? [[e.name, e.role].filter(Boolean).join(" — "), ...text(e.description)] : [];
        }
        if (kind === "volunteering") {
          const e = pair(resume, original, [SectionType.VOLUNTEERING], (s) => s.volunteering, entry?.id);
          return e ? [[e.role, e.organization].filter(Boolean).join(" — "), ...text(e.description)] : [];
        }
        const e = pair(resume, original, [SectionType.LANGUAGE], (s) => s.languages, entry?.id);
        return e ? [e.name] : [];
      }
    }
  })();
  const lines = out.filter((l): l is string => Boolean(l && l.trim()));
  return lines.length > 0 ? lines : null;
}
