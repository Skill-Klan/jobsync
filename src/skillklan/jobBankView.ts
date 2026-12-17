import { companyKey, filtersToParams, NO_FILTERS } from "./recordingsLibrary";

// The shared job bank page as a table (owner 2026-12-17, D209 «Так, за
// макетом»): student · company · position · stage · applied · recordings; a
// search over company and position, stage chips with counts, a period, a
// student picker, a «by company» view. Filters live in the address, like the
// recordings library. A student filters by another student's first name too
// (D210) — the first name is all they see (D180). The employer's posting link
// is shown to everyone (D211). «N recordings →» only when the company key
// matches the recordings library exactly (D212).
//
// Pure — no database, no session: the page loads the rows the viewer may see
// and passes them here.

export const STAGES = ["applied", "interview", "offer"] as const;
export type Stage = (typeof STAGES)[number];
// A draft in a mentor's view of a student's complete bank: not applied yet.
// It has its own chip there, so the chips add up to «All».
export type RowStage = Stage | "other";
const ROW_STAGES: readonly RowStage[] = [...STAGES, "other"];

export const PERIODS = ["week", "month"] as const;
export type Period = (typeof PERIODS)[number] | "all";
export type Sort = "date" | "company";
export type View = "table" | "companies";

export const PAGE_SIZE = 30;
const MAX_PAGE = 10000;
const MAX_QUERY = 120;

export type BankParams = {
  query: string;
  company: string; // a company key — one line of the «by company» view; "" — any
  stage: RowStage | null;
  period: Period;
  name: string; // a first name (D210); "" — everyone
  sort: Sort;
  view: View;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export function parseBankParams(params: Raw): BankParams {
  const stage = one(params.stage);
  const period = one(params.period);
  const page = Number(one(params.page));
  return {
    query: one(params.q).trim().slice(0, MAX_QUERY),
    company: companyKey(one(params.company).slice(0, MAX_QUERY)),
    // `offers=1` — the address of the first version of the page.
    stage: ROW_STAGES.includes(stage as RowStage) ? (stage as RowStage) : one(params.offers) === "1" ? "offer" : null,
    period: PERIODS.includes(period as (typeof PERIODS)[number]) ? (period as Period) : "all",
    name: one(params.name).trim().slice(0, MAX_QUERY),
    sort: one(params.sort) === "company" ? "company" : "date",
    view: one(params.view) === "companies" ? "companies" : "table",
    page: Number.isSafeInteger(page) && page > 0 ? Math.min(page, MAX_PAGE) : 1,
  };
}

// The address for these filters; what is at its default is left out. `student`
// — a mentor's pick of one student's complete bank, kept as it is.
export function bankHref(path: string, params: BankParams, student?: string): string {
  const query = new URLSearchParams();
  if (student) query.set("student", student);
  if (params.query) query.set("q", params.query);
  if (params.company) query.set("company", params.company);
  if (params.stage) query.set("stage", params.stage);
  if (params.period !== "all") query.set("period", params.period);
  if (params.name) query.set("name", params.name);
  if (params.sort !== "date") query.set("sort", params.sort);
  if (params.view !== "table") query.set("view", params.view);
  if (params.page > 1) query.set("page", String(params.page));
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export type BankStatus = { value: string; label: string };
export type BankRow = {
  id: string;
  company: string;
  title: string;
  jobUrl: string | null;
  applied: boolean;
  appliedDate: Date | null;
  createdAt: Date;
  status: BankStatus;
  stages: { occurredAt: Date | null; status: BankStatus }[];
  firstName: string | null;
};

// The one list of offer statuses — the database query of what is shared
// (`jobBank.ts`) and the stage a row shows both read it.
export const OFFER_STATUSES = ["offer", "offer-accepted", "offer-declined"];
const isOffer = (s: BankStatus) => OFFER_STATUSES.includes(s.value);
const isInterview = (s: BankStatus) => s.value === "interview";

// How far a job went: an offer beats an interview beats an application — the
// job's own status or any of its stages. `status` — what the badge says;
// `date` — when that stage happened, if recorded.
export function stageOf(row: BankRow): { stage: RowStage; status: BankStatus; date: Date | null } {
  for (const [stage, test] of [["offer", isOffer], ["interview", isInterview]] as const) {
    const stages = row.stages.filter((s) => test(s.status));
    if (test(row.status) || stages.length) {
      const last = stages.at(-1);
      return { stage, status: test(row.status) ? row.status : last!.status, date: last?.occurredAt ?? null };
    }
  }
  return { stage: row.applied ? "applied" : "other", status: row.status, date: null };
}

const fold = (text: string) => text.toLocaleLowerCase("uk").replace(/\s+/g, " ").trim();
const DAY = 24 * 60 * 60 * 1000;
export const dateOf = (row: BankRow) => row.appliedDate ?? row.createdAt;

function since(period: Period, now: Date): Date | null {
  if (period === "week") return new Date(now.getTime() - 7 * DAY);
  if (period === "month") return new Date(now.getTime() - 30 * DAY);
  return null;
}

// Every filter but the stage: the stage chips count what is left after the
// others, so each chip says how many rows it would show.
function matchesOtherFilters(row: BankRow, params: BankParams, from: Date | null): boolean {
  if (params.query) {
    const query = fold(params.query);
    if (!fold(row.company).includes(query) && !fold(row.title).includes(query)) return false;
  }
  if (params.company && companyKey(row.company) !== params.company) return false;
  if (params.name && fold(row.firstName ?? "") !== fold(params.name)) return false;
  if (from && dateOf(row) < from) return false;
  return true;
}

const byDate = (a: BankRow, b: BankRow) => dateOf(b).getTime() - dateOf(a).getTime() || (a.id < b.id ? 1 : -1);
const byCompany = (a: BankRow, b: BankRow) =>
  fold(a.company).localeCompare(fold(b.company), "uk") || byDate(a, b);

export type BankView = {
  rows: BankRow[]; // this page
  total: number; // all filters applied
  page: number;
  pages: number;
  counts: Record<RowStage | "all", number>;
  filtered: BankRow[]; // all filters applied, sorted — for the «by company» view
};

export function viewBank(all: BankRow[], params: BankParams, now = new Date()): BankView {
  const from = since(params.period, now);
  const rest = all.filter((row) => matchesOtherFilters(row, params, from));
  const counts = { all: rest.length, applied: 0, interview: 0, offer: 0, other: 0 };
  for (const row of rest) counts[stageOf(row).stage] += 1;
  const filtered = (params.stage ? rest.filter((row) => stageOf(row).stage === params.stage) : rest)
    .sort(params.sort === "company" ? byCompany : byDate);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(params.page, pages);
  return {
    rows: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: filtered.length,
    page,
    pages,
    counts,
    filtered,
  };
}

// The first names a viewer may filter by (D210): only those signed on rows
// they already see, each once — never the whole school roster.
export function firstNames(rows: BankRow[]): string[] {
  const names = new Map<string, string>();
  for (const row of rows) {
    const name = row.firstName?.trim();
    if (name && !names.has(fold(name))) names.set(fold(name), name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, "uk"));
}

// A tie between spellings goes to one with capitals — «PrivatBank», not
// «privatbank» typed in a hurry.
const cased = (name: string) => (name !== name.toLowerCase() ? 1 : 0);

export type CompanyGroup = {
  key: string;
  name: string; // the spelling most rows use; a tie — the one with capitals
  jobs: number;
  students: number;
  interviews: number;
  offers: number;
  last: Date;
};

// «By company»: one line per company key — «QA Madness» and «qa madness» are
// one company; «devico» and «devico solutions» are two (D212, no guessing).
export function groupByCompany(rows: BankRow[], owners: (row: BankRow) => string): CompanyGroup[] {
  const groups = new Map<string, { rows: BankRow[]; spellings: Map<string, number> }>();
  for (const row of rows) {
    const key = companyKey(row.company);
    const group = groups.get(key) ?? { rows: [] as BankRow[], spellings: new Map<string, number>() };
    group.rows.push(row);
    group.spellings.set(row.company, (group.spellings.get(row.company) ?? 0) + 1);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([key, { rows: list, spellings }]) => ({
      key,
      name: [...spellings.entries()].sort((a, b) => b[1] - a[1] || cased(b[0]) - cased(a[0]) || a[0].localeCompare(b[0]))[0][0],
      jobs: list.length,
      students: new Set(list.map(owners)).size,
      interviews: list.filter((row) => stageOf(row).stage === "interview").length,
      offers: list.filter((row) => stageOf(row).stage === "offer").length,
      last: new Date(Math.max(...list.map((row) => dateOf(row).getTime()))),
    }))
    .sort((a, b) => b.jobs - a.jobs || b.last.getTime() - a.last.getTime());
}

// How many recordings each company has in the library, by company key.
export function recordingCounts(recordings: { company: string | null }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { company } of recordings) {
    const key = companyKey(company);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// «N recordings →» (D212): only an exact company-key match; the library opens
// with that company picked. Its folder then opens by itself — the only company
// left; `open` would toggle it shut again (InterviewRecordingsLibrary).
// `back` — the bank's own address (its filters and page), so the library can
// offer «← To the job bank» right back to it (UI review of #159).
export function recordingsLink(
  company: string,
  counts: Map<string, number>,
  back?: string,
): { href: string; count: number } | null {
  const key = companyKey(company);
  const count = key ? counts.get(key) ?? 0 : 0;
  if (!count) return null;
  // Built by the library's own address builder, so a renamed parameter there
  // cannot quietly break these links.
  const query = filtersToParams({ ...NO_FILTERS, company: key });
  const safeBack = bankReturn(back);
  if (safeBack) query.set("back", safeBack);
  return { href: `/dashboard/interviews?${query}`, count };
}

export const SHARED_BANK_PATH = "/dashboard/myjobs/shared";
const MAX_BACK = 2000;
const HERE = "https://here.invalid";

// The way back from the recordings library to the shared bank: only the
// bank's own page on this site, with its query — never another site
// (`//evil.example/…`), another page or a `javascript:` address read from a
// link someone was sent.
export function bankReturn(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_BACK) return null;
  try {
    const url = new URL(value, HERE);
    if (url.origin !== HERE || url.pathname !== SHARED_BANK_PATH) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

// The employer's posting (D211): only a web address — never `javascript:` or
// anything else a student may have typed into the field.
export function postingUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
