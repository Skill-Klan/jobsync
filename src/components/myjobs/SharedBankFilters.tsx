"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchInput } from "../SearchInput";
import { useTranslations } from "@/i18n/client";

type Option = { value: string; label: string };

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm";
const SEARCH_DELAY_MS = 300;

// The shared job bank's search, period and person pickers (D209): each change
// applies at once — no «Apply» button — and lands in the address, so a link
// keeps the selection. Changing a filter returns to the first page.
export default function SharedBankFilters({
  query,
  period,
  person,
}: {
  query: string;
  period: string;
  // A mentor picks a student's complete bank (`student`, D181); anyone else
  // filters by first name (`name`, D210).
  person: { param: "student" | "name"; value: string; options: Option[] };
}) {
  const t = useTranslations("jobs");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [text, setText] = useState(query);
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setText(query), [query]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const apply = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams?.toString() ?? "");
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    next.delete("offers");
    const target = next.toString();
    startTransition(() => router.replace(target ? `${pathname}?${target}` : pathname, { scroll: false }));
  };

  const onSearch = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => apply("q", value.trim()), SEARCH_DELAY_MS);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="shared-bank-filters">
      <SearchInput value={text} onChange={onSearch} placeholder={t("sharedBank.search")} />
      <select
        aria-label={person.param === "student" ? t("sharedBank.students") : t("sharedBank.colStudent")}
        className={selectClass}
        value={person.value}
        onChange={(event) => apply(person.param, event.target.value)}
      >
        <option value="">{person.param === "student" ? t("sharedBank.choose") : t("sharedBank.allStudents")}</option>
        {person.options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      <select
        aria-label={t("sharedBank.period")}
        className={selectClass}
        value={period}
        onChange={(event) => apply("period", event.target.value === "all" ? "" : event.target.value)}
      >
        <option value="all">{t("sharedBank.periodAll")}</option>
        <option value="week">{t("sharedBank.periodWeek")}</option>
        <option value="month">{t("sharedBank.periodMonth")}</option>
      </select>
    </div>
  );
}
