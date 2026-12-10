import { SectionType, type Resume, type ResumeSection } from "@/models/profile.model";
import type { InlineEditTarget } from "./ResumeInlineEditor";

// Resume builder R7 (D179): on the other-language version, the entry being
// edited shows the same entry of the original in grey, so the person
// translates with the original before their eyes. The version was copied
// entry by entry, so an entry's place among those of its kind is its pair —
// as long as both still hold as many entries of that kind and the pair agrees
// on what a translation keeps (the dates; a language's level). Otherwise no
// hint: better none than another entry's text (code review of R7).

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

const time = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : null);
export const sameDates =
  <T>(start: (e: T) => Date | string | null | undefined, end?: (e: T) => Date | string | null | undefined) =>
  (a: T, b: T) =>
    time(start(a)) === time(start(b)) && (!end || time(end(a)) === time(end(b)));

// The entry with this id among all of its kind in `resume`, and the one in
// the same place in `original`, when the two still line up.
function pair<T extends { id?: string }>(
  resume: Resume,
  original: Resume,
  types: SectionType[],
  entries: (s: ResumeSection) => T[] | undefined,
  id: string | undefined,
  same: (mine: T, theirs: T) => boolean,
): T | undefined {
  if (!id) return undefined;
  const mine = sections(resume, types).flatMap((s) => entries(s) ?? []);
  const theirs = sections(original, types).flatMap((s) => entries(s) ?? []);
  const i = mine.findIndex((e) => e.id === id);
  if (i < 0 || mine.length !== theirs.length) return undefined;
  return same(mine[i], theirs[i]) ? theirs[i] : undefined;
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
        const e = pair(resume, original, [SectionType.EXPERIENCE], (s) => s.workExperiences, target.section.workExperiences?.[0]?.id, sameDates((e) => e.startDate, (e) => e.endDate));
        return e ? [[e.jobTitle?.label, e.Company?.label].filter(Boolean).join(" — "), ...text(e.description)] : [];
      }
      case "education": {
        const e = pair(resume, original, [SectionType.EDUCATION], (s) => s.educations, target.section.educations?.[0]?.id, sameDates((e) => e.startDate, (e) => e.endDate));
        return e ? [[e.degree, e.fieldOfStudy].filter(Boolean).join(", "), e.institution, ...text(e.description)] : [];
      }
      case "certification": {
        const e = pair(resume, original, CERT_TYPES, (s) => s.licenseOrCertifications, target.section.licenseOrCertifications?.[0]?.id, sameDates((e) => e.issueDate));
        return e ? [e.title, e.organization] : [];
      }
      case "extra": {
        const { kind, entry } = target.target;
        if (kind === "project") {
          const e = pair(resume, original, [SectionType.PROJECT], (s) => s.projects, entry?.id, sameDates((e) => e.startDate, (e) => e.endDate));
          return e ? [[e.name, e.role].filter(Boolean).join(" — "), ...text(e.description)] : [];
        }
        if (kind === "volunteering") {
          const e = pair(resume, original, [SectionType.VOLUNTEERING], (s) => s.volunteering, entry?.id, sameDates((e) => e.startDate, (e) => e.endDate));
          return e ? [[e.role, e.organization].filter(Boolean).join(" — "), ...text(e.description)] : [];
        }
        const e = pair(resume, original, [SectionType.LANGUAGE], (s) => s.languages, entry?.id, (a, b) => a.level === b.level);
        return e ? [e.name] : [];
      }
    }
  })();
  const lines = out.filter((l): l is string => Boolean(l && l.trim()));
  return lines.length > 0 ? lines : null;
}
