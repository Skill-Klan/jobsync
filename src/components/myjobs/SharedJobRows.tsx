import { DATE_PATTERNS } from "@/i18n/dates";
import { getFormatDate, getLabel, getTranslations } from "@/i18n/server";
import type { loadJobBank } from "@/skillklan/jobBank";

export default async function SharedJobRows({ rows }: {
  rows: NonNullable<Awaited<ReturnType<typeof loadJobBank>>>["rows"];
}) {
  const [t, format, label] = await Promise.all([getTranslations("jobs"), getFormatDate(), getLabel()]);
  if (!rows.length) return <p className="text-muted-foreground">{t("sharedBank.empty")}</p>;
  return (
    <ul className="grid gap-3" data-testid="shared-job-rows">
      {rows.map((job) => (
        <li key={job.id} className="rounded-lg border bg-card p-4">
          <h3 className="font-medium">{job.JobTitle.value} · {job.Company.value}</h3>
          <p>{label("jobStatus", job.Status)}</p>
          {job.student && (
            <p className="text-sm">
              {job.student.name}
              {job.student.telegramUsername && (
                <> · <a className="underline" href={`https://t.me/${job.student.telegramUsername}`}>{t("sharedBank.telegram")}</a></>
              )}
            </p>
          )}
          {job.appliedDate && <p className="text-sm">{t("sharedBank.applied", { date: format(job.appliedDate, DATE_PATTERNS.date) })}</p>}
          {!!job.stages.length && (
            <ul className="list-inside list-disc text-sm">
              {job.stages.map(({ occurredAt, StageType }, index) => (
                <li key={index}>
                  {label("jobStatus", StageType.Status)}{occurredAt && ` · ${format(occurredAt, DATE_PATTERNS.date)}`}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
