import Link from "next/link";
import { notFound } from "next/navigation";
import SharedBankFilters from "@/components/myjobs/SharedBankFilters";
import { SharedBankCompanies, SharedBankTable } from "@/components/myjobs/SharedBankTable";
import { getTranslations } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { loadJobBankAccess, loadSharedBankRows } from "@/skillklan/jobBank";
import { loadRecordingCounts } from "@/skillklan/bankRecordings";
import { BANK_ROW_LIMIT } from "@/skillklan/jobBank";
import {
  bankHref,
  firstNames,
  groupByCompany,
  PAGE_SIZE,
  parseBankParams,
  STAGES,
  viewBank,
  type BankParams,
  type RowStage,
  SHARED_BANK_PATH,
} from "@/skillklan/jobBankView";
import { companyKey } from "@/skillklan/recordingsLibrary";

const path = SHARED_BANK_PATH;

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
  // This page as it is now — the recordings library links back to it.
  const here = bankHref(path, params, student);
  const href = (change: Partial<BankParams>) => bankHref(path, { ...params, page: 1, ...change }, student);
  let unnamedStudents = 0;
  const people = access.canViewStudentBanks
    ? {
        param: "student" as const,
        value: student,
        options: [...access.students.values()].map((student) => ({
          value: String(student.userId),
          label: student.fullName || student.firstName || t("sharedBank.unnamedStudent", { number: ++unnamedStudents }),
        })),
      }
    : { param: "name" as const, value: params.name, options: firstNames(loaded.rows).map((n) => ({ value: n, label: n })) };
  const from = view.total ? (view.page - 1) * PAGE_SIZE + 1 : 0;
  const to = (view.page - 1) * PAGE_SIZE + view.rows.length;
  // 40 px tall on a phone — a finger has to hit it; 32 px from `sm` up.
  const chip = (active: boolean) => cn(
    "inline-flex min-h-10 items-center gap-1.5 rounded-md border px-3 py-1 text-sm sm:min-h-8 sm:px-2.5",
    active ? "border-foreground/40 bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
  );
  const stageLabel = { applied: "stageApplied", interview: "stageInterview", offer: "stageOffer", other: "stageOther" } as const;
  // Drafts exist only in a mentor's view of one student's complete bank; their
  // chip appears only then, so the chips always add up to «All».
  const stages: RowStage[] = view.counts.other || params.stage === "other" ? [...STAGES, "other"] : [...STAGES];
  const filtersOn = Boolean(params.query || params.company || params.stage || params.period !== "all" || params.name);
  const resetHref = bankHref(path, { ...parseBankParams({}), sort: params.sort, view: params.view }, student);
  // Named as on its «by company» line: the spelling most rows use.
  const companyName = params.company
    ? groupByCompany(loaded.rows.filter((row) => companyKey(row.company) === params.company), (row) => row.id)[0]?.name ??
      params.company
    : "";
  // A student counts people by the first names they see (D180): two «Олена»
  // are one name to them, as in the table.
  const personOf = access.canViewStudentBanks
    ? (row: { id: string }) => String(loaded.ownerOf.get(row.id) ?? row.id)
    : (row: { id: string; firstName: string | null }) => row.firstName?.toLocaleLowerCase("uk") ?? row.id;

  return (
    <section className="col-span-3 space-y-4 py-4">
      <Link className="text-sm underline" href="/dashboard/myjobs">{t("sharedBank.own")}</Link>
      <h1 className="text-2xl font-semibold">{selected
        ? t("sharedBank.studentTitle", { name: people.options.find((option) => option.value === String(selected.userId))?.label ?? t("sharedBank.choose") })
        : t("sharedBank.title")}</h1>

      <SharedBankFilters query={params.query} period={params.period} person={people} />

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={t("sharedBank.stages")} className="flex flex-wrap gap-2">
          <Link href={href({ stage: null })} className={chip(!params.stage)} aria-current={!params.stage ? "true" : undefined}>
            {t("sharedBank.stageAll")} <span className="tabular-nums">{view.counts.all}</span>
          </Link>
          {stages.map((stage) => (
            <Link key={stage} href={href({ stage })} className={chip(params.stage === stage)}
              aria-current={params.stage === stage ? "true" : undefined}>
              {t(`sharedBank.${stageLabel[stage]}`)} <span className="tabular-nums">{view.counts[stage]}</span>
            </Link>
          ))}
        </nav>
        {companyName && (
          <Link href={href({ company: "" })} className={chip(true)} title={t("sharedBank.companyClear")}>
            {t("sharedBank.company", { name: companyName })} <span aria-hidden="true">×</span>
            <span className="sr-only">{t("sharedBank.companyClear")}</span>
          </Link>
        )}
        {filtersOn && (
          <Link href={resetHref} className="text-sm text-muted-foreground underline">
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

      {loaded.truncated && (
        <p className="text-sm text-muted-foreground">{t("sharedBank.truncated", { count: BANK_ROW_LIMIT })}</p>
      )}

      {view.total === 0 ? (
        <div className="space-y-3 py-8 text-center text-muted-foreground">
          <p>{t(filtersOn ? "sharedBank.emptyFiltered" : "sharedBank.empty")}</p>
          {filtersOn && (
            <Link href={resetHref} className={cn(chip(false), "mx-auto")}>{t("sharedBank.reset")}</Link>
          )}
        </div>
      ) : params.view === "companies" ? (
        <SharedBankCompanies
          groups={groupByCompany(view.filtered, personOf)}
          recordings={recordings}
          companyHref={(key) => href({ company: key, view: "table" })}
          back={here}
        />
      ) : (
        <>
          <SharedBankTable
            rows={view.rows}
            recordings={recordings}
            showStudent={!selected}
            sort={{ date: href({ sort: "date" }), company: href({ sort: "company" }), current: params.sort }}
            back={here}
          />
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
        </>
      )}
    </section>
  );
}
