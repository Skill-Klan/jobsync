// @vitest-environment node
import {
  bankHref,
  firstNames,
  groupByCompany,
  parseBankParams,
  postingUrl,
  recordingCounts,
  recordingsLink,
  stageOf,
  viewBank,
  type BankRow,
} from "@/skillklan/jobBankView";
import { parseFilters } from "@/skillklan/recordingsLibrary";

const now = new Date("2026-12-17T12:00:00Z");
const days = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
const status = (value: string) => ({ value, label: value });
let seq = 0;
function row(over: Partial<BankRow> = {}): BankRow {
  seq += 1;
  return {
    id: `job-${seq}`,
    company: "Acme",
    title: "QA Engineer",
    jobUrl: null,
    applied: true,
    appliedDate: days(1),
    createdAt: days(1),
    status: status("applied"),
    stages: [],
    firstName: "Олена",
    ...over,
  };
}
const params = (raw: Record<string, string> = {}) => parseBankParams(raw);

// D209: the stage column says how far a job went — an offer beats an interview
// beats an application, whether it is the job's status or one of its stages.
describe("stageOf", () => {
  it("takes the furthest stage from the status or the stages", () => {
    expect(stageOf(row()).stage).toBe("applied");
    expect(stageOf(row({ status: status("interview") })).stage).toBe("interview");
    const interviewed = row({ stages: [{ occurredAt: days(3), status: status("interview") }] });
    expect(stageOf(interviewed)).toMatchObject({ stage: "interview", date: days(3) });
    const offered = row({
      status: status("interview"),
      stages: [
        { occurredAt: days(5), status: status("interview") },
        { occurredAt: days(2), status: status("offer-accepted") },
      ],
    });
    expect(stageOf(offered)).toMatchObject({ stage: "offer", status: { value: "offer-accepted" }, date: days(2) });
    expect(stageOf(row({ applied: false, appliedDate: null, status: status("draft") })).stage).toBe("other");
  });
});

// D209: a search over company and position, stage chips with counts, a period;
// D210: a first-name filter. Case and spacing don't matter — students type
// «QA» and «qa», «PrivatBank» and «privatbank».
describe("viewBank filters", () => {
  const rows = [
    row({ company: "GlobalLogic", title: "QA Engineer", status: status("interview"), firstName: "Олена", appliedDate: days(2) }),
    row({ company: "privatbank", title: "Manual QA", status: status("offer"), firstName: "Максим", appliedDate: days(10) }),
    row({ company: "Zeeks", title: "qa", firstName: "олена", appliedDate: days(40) }),
    row({ company: "Dashdevs", title: "Business Analyst", firstName: null, appliedDate: days(3) }),
  ];

  it("searches company and position, ignoring case", () => {
    expect(viewBank(rows, params({ q: "PRIVAT" }), now).filtered.map((r) => r.company)).toEqual(["privatbank"]);
    expect(viewBank(rows, params({ q: "analyst" }), now).filtered.map((r) => r.company)).toEqual(["Dashdevs"]);
    expect(viewBank(rows, params({ q: "qa" }), now).total).toBe(3);
  });

  it("counts each stage after the other filters, then narrows to the chosen one", () => {
    const view = viewBank(rows, params({ stage: "offer", period: "month" }), now);
    expect(view.counts).toEqual({ all: 3, applied: 1, interview: 1, offer: 1, other: 0 });
    expect(view.filtered.map((r) => r.company)).toEqual(["privatbank"]);
  });

  it("keeps only the period's rows", () => {
    expect(viewBank(rows, params({ period: "week" }), now).filtered.map((r) => r.company)).toEqual(["GlobalLogic", "Dashdevs"]);
    expect(viewBank(rows, params(), now).total).toBe(4);
  });

  it("filters by first name, whatever its case (D210)", () => {
    expect(viewBank(rows, params({ name: "ОЛЕНА" }), now).filtered.map((r) => r.company)).toEqual(["GlobalLogic", "Zeeks"]);
  });

  it("sorts by date, newest first, or by company", () => {
    expect(viewBank(rows, params(), now).filtered.map((r) => r.company)).toEqual(["GlobalLogic", "Dashdevs", "privatbank", "Zeeks"]);
    expect(viewBank(rows, params({ sort: "company" }), now).filtered.map((r) => r.company)).toEqual(["Dashdevs", "GlobalLogic", "privatbank", "Zeeks"]);
  });

  // A mentor's view of one student's complete bank holds drafts too; they get
  // their own count, so the chips add up to «All» (UI review).
  it("counts drafts apart, so the stages add up to all", () => {
    const withDraft = [...rows, row({ company: "Draft Co", applied: false, status: status("draft"), appliedDate: null, createdAt: days(1) })];
    const view = viewBank(withDraft, params(), now);
    expect(view.counts).toEqual({ all: 5, applied: 2, interview: 1, offer: 1, other: 1 });
    expect(viewBank(withDraft, params({ stage: "other" }), now).filtered.map((r) => r.company)).toEqual(["Draft Co"]);
  });

  // «By company» → table: the same exact company key the group was built on
  // (D212), not a substring search over company and position (code and
  // architecture review).
  it("filters by the exact company key", () => {
    const same = [row({ company: "QA Madness" }), row({ company: "qa-madness" }), row({ company: "QA Madness Labs" }), row({ company: "Acme", title: "QA Madness fan" })];
    const view = viewBank(same, params({ company: "QA Madness" }), now);
    expect(view.filtered.map((r) => r.company).sort()).toEqual(["QA Madness", "qa-madness"]);
    expect(params({ company: "QA Madness" }).company).toBe("qamadness");
  });

  it("pages by 30 and keeps a page past the end on the last one", () => {
    const many = Array.from({ length: 31 }, (_, i) => row({ appliedDate: days(i) }));
    expect(viewBank(many, params(), now)).toMatchObject({ total: 31, pages: 2, page: 1 });
    expect(viewBank(many, params(), now).rows).toHaveLength(30);
    expect(viewBank(many, params({ page: "9" }), now)).toMatchObject({ page: 2, rows: [many[30]] });
  });
});

// The first version's address (`offers=1`) still opens offers; unknown values
// fall back to the defaults, and the defaults stay out of the address.
describe("parseBankParams and bankHref", () => {
  it("reads the old offers flag and ignores junk", () => {
    expect(params({ offers: "1" }).stage).toBe("offer");
    expect(params({ stage: "nope", period: "year", sort: "x", view: "y", page: "-3" })).toEqual(params());
  });

  it("round-trips through the address", () => {
    const p = params({ q: "qa", company: "eleks", stage: "interview", period: "week", name: "Олена", sort: "company", view: "companies", page: "2" });
    const href = bankHref("/b", p, "7");
    expect(parseBankParams(Object.fromEntries(new URL(href, "https://x.invalid").searchParams))).toEqual(p);
    expect(href).toContain("student=7");
    expect(bankHref("/b", params())).toBe("/b");
  });
});

// D210: a student picks among the first names already on the rows they see —
// not the school roster; unsigned rows (no first name, D180) add nothing.
it("offers only the first names on the rows, each once", () => {
  expect(firstNames([row({ firstName: "Олена" }), row({ firstName: "олена" }), row({ firstName: null }), row({ firstName: "Анна" })]))
    .toEqual(["Анна", "Олена"]);
});

// D209 «За компаніями»; D212: one company is one exact key — case and spaces
// don't split it, a longer name is another company.
it("groups by the exact company key", () => {
  const rows = [
    row({ company: "QA Madness", firstName: "Олена" }),
    row({ company: "qa madness", status: status("interview"), firstName: "Максим" }),
    row({ company: "QA Madness", status: status("offer"), firstName: "Олена" }),
    row({ company: "devico solutions" }),
    row({ company: "devico" }),
  ];
  const owners = new Map(rows.map((r) => [r.id, r.firstName ?? r.id]));
  const groups = groupByCompany(rows, (r) => owners.get(r.id)!);
  expect(groups[0]).toMatchObject({ key: "qamadness", name: "QA Madness", jobs: 3, students: 2, interviews: 1, offers: 1 });
  expect(groups.map((g) => g.key).sort()).toEqual(["devico", "devicosolutions", "qamadness"]);
  // A tie between spellings: the one with capitals names the group.
  const tie = groupByCompany([row({ company: "privatbank" }), row({ company: "PrivatBank" })], (r) => r.id);
  expect(tie[0].name).toBe("PrivatBank");
});

// D212: «N recordings →» only for an exact company-key match, and it opens
// the library on that company.
describe("recordingsLink", () => {
  const counts = recordingCounts([{ company: "GlobalLogic" }, { company: "Global Logic" }, { company: "devico" }, { company: null }]);

  it("links an exact match with its count", () => {
    expect(recordingsLink("globallogic", counts)).toEqual({ href: "/dashboard/interviews?company=globallogic", count: 2 });
  });

  // The library must read the link back as that company picked — whatever its
  // parameters are called (architecture review). Nothing in `open`: the one
  // company left opens by itself, and `open` toggles it shut (seen on prod
  // 2026-12-17: the folder came up closed).
  it("opens the library with that company picked and nothing toggled", () => {
    const href = recordingsLink("Global Logic", counts)!.href;
    const filters = parseFilters(new URL(href, "https://x.invalid").searchParams);
    expect(filters.company).toBe("globallogic");
    expect(filters.open).toEqual([]);
  });

  // The way back to the bank (UI review of #159): the bank's own page on this
  // site with its query, nothing else.
  it("carries the bank's address back, and only that", () => {
    const back = "/dashboard/myjobs/shared?q=qa&page=2";
    const href = recordingsLink("globallogic", counts, back)!.href;
    const query = new URL(href, "https://x.invalid").searchParams;
    expect(query.get("back")).toBe(back);
    expect(parseFilters(query).company).toBe("globallogic");
    for (const bad of ["/\\evil.example/dashboard/myjobs/shared", "/\t/evil.example/dashboard/myjobs/shared", "/dashboard/myjobs/shared/../profile", "//evil.example/dashboard/myjobs/shared", "https://evil.example/dashboard/myjobs/shared", "/dashboard/myjobs", "javascript:alert(1)", `/dashboard/myjobs/shared?q=${"a".repeat(2000)}`]) {
      expect(new URL(recordingsLink("globallogic", counts, bad)!.href, "https://x.invalid").searchParams.has("back")).toBe(false);
    }
  });

  it("gives no link to a partial match or a company without recordings", () => {
    expect(recordingsLink("devico solutions", counts)).toBeNull();
    expect(recordingsLink("Zeeks", counts)).toBeNull();
    expect(recordingsLink("", counts)).toBeNull();
  });
});

// D211: the employer's posting is shown — but only as a web address.
it("shows only http and https posting links", () => {
  expect(postingUrl("https://jobs.example.invalid/1")).toBe("https://jobs.example.invalid/1");
  expect(postingUrl(" http://example.invalid ")).toBe("http://example.invalid/");
  expect(postingUrl("javascript:alert(1)")).toBeNull();
  expect(postingUrl("not a url")).toBeNull();
  expect(postingUrl(null)).toBeNull();
});
