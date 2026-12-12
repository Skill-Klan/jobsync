import Link from "next/link";
import { notFound } from "next/navigation";
import SharedJobRows from "@/components/myjobs/SharedJobRows";
import { getTranslations } from "@/i18n/server";
import { loadJobBank, loadJobBankAccess } from "@/skillklan/jobBank";

const path = "/dashboard/myjobs/shared";

export default async function SharedJobBank({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, access, t] = await Promise.all([searchParams, loadJobBankAccess(), getTranslations("jobs")]);
  if (!access) return <p className="col-span-3 p-4">{t("sharedBank.unavailable")}</p>;
  const student = typeof params.student === "string" ? params.student : "";
  const studentId = student ? Number(student) : undefined;
  const company = typeof params.company === "string" ? params.company.trim().slice(0, 120) : "";
  const offersOnly = params.offers === "1";
  const rawPage = Number(params.page);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 10000) : 1;
  const result = await loadJobBank({ studentId, company, offersOnly, page });
  if (!result) notFound();
  const selected = studentId === undefined ? undefined : access.students.get(studentId);
  const pageHref = (nextPage: number) => {
    const query = new URLSearchParams({ page: String(nextPage) });
    if (student) query.set("student", student);
    if (company) query.set("company", company);
    if (offersOnly) query.set("offers", "1");
    return `${path}?${query}`;
  };

  return (
    <section className="col-span-3 space-y-4 py-4">
      <Link className="underline" href="/dashboard/myjobs">{t("sharedBank.own")}</Link>
      <h1 className="text-2xl font-semibold">{selected
        ? t("sharedBank.studentTitle", { name: selected.fullName || String(selected.userId) })
        : t("sharedBank.title")}</h1>
      <form action={path} className="flex flex-wrap items-end gap-3">
        {access.canViewStudentBanks && (
          <label className="grid gap-1">
            {t("sharedBank.students")}
            <select name="student" className="rounded border bg-background p-2" defaultValue={student}>
              <option value="">{t("sharedBank.choose")}</option>
              {[...access.students.values()].map((person) => (
                <option key={person.userId} value={person.userId}>{person.fullName || String(person.userId)}</option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1">
          {t("sharedBank.company")}
          <input name="company" maxLength={120} className="rounded border bg-background p-2" defaultValue={company} />
        </label>
        <label className="flex items-center gap-2 p-2">
          <input type="checkbox" name="offers" value="1" defaultChecked={offersOnly} />
          {t("sharedBank.offers")}
        </label>
        <button type="submit" className="rounded bg-primary px-4 py-2 text-primary-foreground">{t("sharedBank.filter")}</button>
      </form>
      <SharedJobRows rows={result.rows} />
      <div className="flex gap-4">
        {page > 1 && <Link href={pageHref(page - 1)} className="underline">{t("sharedBank.previous")}</Link>}
        {result.hasNext && page < 10000 && <Link href={pageHref(page + 1)} className="underline">{t("sharedBank.next")}</Link>}
      </div>
    </section>
  );
}
