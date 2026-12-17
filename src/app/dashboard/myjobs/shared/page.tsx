import Link from "next/link";
import { notFound } from "next/navigation";
import SharedBankFilters from "@/components/myjobs/SharedBankFilters";
import { SharedBankCompanies, SharedBankTable } from "@/components/myjobs/SharedBankTable";
import { getTranslations } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { loadJobBankAccess, loadSharedBankRows } from "@/skillklan/jobBank";
import {
  bankHref,
  firstNames,
  groupByCompany,
  parseBankParams,
  recordingCounts,
  STAGES,
  viewBank,
  type BankParams,
} from "@/skillklan/jobBankView";
import { isRecordingsConfigured, listRecordings } from "@/skillklan/interviewRecordings";

const path = "/dashboard/myjobs/shared";
// The library is cached for 5 minutes; a cold Drive must not hold the page —
// without an answer in time the table just has no recording links.
const RECORDINGS_WAIT_MS = 3000;

async function loadRecordingCounts(): Promise<Map<string, number>> {
  if (!isRecordingsConfigured()) return new Map();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const recordings = await Promise.race([
      listRecordings(),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), RECORDINGS_WAIT_MS); }),
    ]);
    return recordingCounts(recordings ?? []);
  } catch {
    return new Map();
  } finally {
    clearTimeout(timer);
  }
}

export default async function SharedJobBank({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [raw, access, t] = await Promise.all([searchParams, loadJobBankAccess(), getTranslations("jobs")]);
  if (!access) return <p className="col-span-3 p-4">{t("sharedBank.unavailable")}</p>;
  const student = typeof raw.student === "string" ? raw.student : "";
  const studentId = student ? Number(student) : undefined;
  const params = parseBankParams(raw);
  const [loaded, recordings] = await Promise.all([loadSharedBankRows({ studentId }), loadRecordingCounts()]);
  if (!loaded) notFound();

  const view = viewBank(loaded.rows, params);
  const selected = studentId === undefined ? undefined : access.students.get(studentId);
  const href = (change: Partial<BankParams>) => bankHref(path, { ...params, page: 1, ...change }, student);
  const people = access.canViewStudentBanks
    ? {
        param: "student" as const,
        value: student,
        options: [...access.students.values()].map((p) => ({ value: String(p.userId), label: p.fullName || String(p.userId) })),
      }
    : { param: "name" as const, value: params.name, options: firstNames(loaded.rows).map((n) => ({ value: n, label: n })) };
  const from = view.total ? (view.page - 1) * 30 + 1 : 0;
  const to = (view.page - 1) * 30 + view.rows.length;
  const chip = (active: boolean) => cn(
    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm",
    active ? "border-foreground/40 bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
  );
  const stageLabel = { applied: "stageApplied", interview: "stageInterview", offer: "stageOffer" } as const;
  const filtersOn = Boolean(params.query || params.stage || params.period !== "all" || params.name);

  return (
    <section className="col-span-3 space-y-4 py-4">
      <Link className="text-sm underline" href="/dashboard/myjobs">{t("sharedBank.own")}</Link>
      <h1 className="text-2xl font-semibold">{selected
        ? t("sharedBank.studentTitle", { name: selected.fullName || String(selected.userId) })
        : t("sharedBank.title")}</h1>

      <SharedBankFilters query={params.query} period={params.period} person={people} />

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={t("sharedBank.stages")} className="flex flex-wrap gap-2">
          <Link href={href({ stage: null })} className={chip(!params.stage)} aria-current={!params.stage ? "true" : undefined}>
            {t("sharedBank.stageAll")} <span className="tabular-nums">{view.counts.all}</span>
          </Link>
          {STAGES.map((stage) => (
            <Link key={stage} href={href({ stage })} className={chip(params.stage === stage)}
              aria-current={params.stage === stage ? "true" : undefined}>
              {t(`sharedBank.${stageLabel[stage]}`)} <span className="tabular-nums">{view.counts[stage]}</span>
            </Link>
          ))}
        </nav>
        {filtersOn && (
          <Link href={bankHref(path, { ...parseBankParams({}), sort: params.sort, view: params.view }, student)}
            className="text-sm text-muted-foreground underline">
            {t("sharedBank.reset")}
          </Link>
        )}
        <nav aria-label={t("sharedBank.views")} className="ml-auto flex gap-2">
          <Link href={href({ view: "table" })} className={chip(params.view === "table")}
            aria-current={params.view === "table" ? "true" : undefined}>{t("sharedBank.viewTable")}</Link>
          <Link href={href({ view: "companies" })} className={chip(params.view === "companies")}
            aria-current={params.view === "companies" ? "true" : undefined}>{t("sharedBank.viewCompanies")}</Link>
        </nav>
      </div>

      {params.view === "companies" ? (
        <SharedBankCompanies
          groups={groupByCompany(view.filtered, (row) => String(loaded.ownerOf.get(row.id) ?? row.id))}
          recordings={recordings}
          companyHref={(name) => href({ query: name, view: "table" })}
        />
      ) : (
        <>
          <SharedBankTable
            rows={view.rows}
            recordings={recordings}
            showStudent={!selected}
            sort={{ date: href({ sort: "date" }), company: href({ sort: "company" }), current: params.sort }}
          />
          {view.total > 0 && (
            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
              <span>{t("sharedBank.shown", { from, to, total: view.total })}</span>
              {view.page > 1 && (
                <Link href={bankHref(path, { ...params, page: view.page - 1 }, student)} className="underline">
                  {t("sharedBank.previous")}
                </Link>
              )}
              {view.page < view.pages && (
                <Link href={bankHref(path, { ...params, page: view.page + 1 }, student)} className="underline">
                  {t("sharedBank.next")}
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
