// Plain text of the resume builder's R1 sections — projects, languages,
// volunteering — for the AI resume review (preprocessing) and the automation
// match (resumeText). One formatter, so both read the same thing.

type DateLike = Date | string | null | undefined;

export type ExtraSectionLike = {
  sectionType: string;
  projects?: Array<{
    name: string;
    role?: string | null;
    url?: string | null;
    startDate?: DateLike;
    endDate?: DateLike;
    description?: string | null;
  }>;
  languages?: Array<{ name: string; level: string }>;
  volunteering?: Array<{
    organization: string;
    role: string;
    startDate: DateLike;
    endDate?: DateLike;
    description?: string | null;
  }>;
};

const LEVEL_TEXT: Record<string, string> = { native: "Native" };

const monthYear = (value: DateLike) =>
  value
    ? new Date(value).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
    : "";

const dates = (start: DateLike, end: DateLike, ongoing: boolean) => {
  const from = monthYear(start);
  const to = end ? monthYear(end) : ongoing && from ? "Present" : "";
  return [from, to].filter(Boolean).join(" - ");
};

export function extraSectionText(section: ExtraSectionLike): string {
  switch (section.sectionType) {
    case "project": {
      const entries = (section.projects ?? []).map((p) =>
        [
          `Project: ${p.name}`,
          p.role ? `Role: ${p.role}` : "",
          dates(p.startDate, p.endDate, false) ? `Dates: ${dates(p.startDate, p.endDate, false)}` : "",
          p.url ? `Link: ${p.url}` : "",
          p.description ? `Description: ${p.description}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
      return entries.length ? `## PROJECTS\n${entries.join("\n\n")}` : "";
    }
    case "language": {
      const lines = (section.languages ?? []).map((l) => `${l.name}: ${LEVEL_TEXT[l.level] ?? l.level}`);
      return lines.length ? `## LANGUAGES\n${lines.join("\n")}` : "";
    }
    case "volunteering": {
      const entries = (section.volunteering ?? []).map((v) =>
        [
          `Organization: ${v.organization}`,
          `Role: ${v.role}`,
          `Dates: ${dates(v.startDate, v.endDate, true)}`,
          v.description ? `Description: ${v.description}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
      return entries.length ? `## VOLUNTEERING\n${entries.join("\n\n")}` : "";
    }
    default:
      return "";
  }
}
