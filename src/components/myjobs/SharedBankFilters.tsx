"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { SearchInput } from "../SearchInput";
import { useTranslations } from "@/i18n/client";

type Option = { value: string; label: string };

const selectClass = "h-10 appearance-none rounded-md border bg-background pl-3 pr-9 text-sm forced-colors:appearance-auto forced-colors:pr-3 sm:h-8";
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
  const [text, setText] = useState(query);
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The search this field last sent. The page answers with it trimmed and
  // perhaps after more typing — that answer must not overwrite the field. Only
  // a search changed elsewhere («Reset filters», a link) replaces the text.
  const sent = useRef(query);

  useEffect(() => {
    if (query === sent.current) return;
    sent.current = query;
    setText(query);
  }, [query]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const apply = (key: string, value: string) => {
    // The address as it is now, not as it was when typing began: a stage or
    // period picked meanwhile stays.
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    // `offers=1` — the first version's address — becomes the stage it means.
    if (next.get("offers") === "1" && !next.has("stage")) next.set("stage", "offer");
    next.delete("offers");
    const target = next.toString();
    startTransition(() => router.replace(target ? `${pathname}?${target}` : pathname, { scroll: false }));
  };

  const onSearch = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      sent.current = value.trim();
      apply("q", sent.current);
    }, SEARCH_DELAY_MS);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="shared-bank-filters">
      <SearchInput value={text} onChange={onSearch} placeholder={t("sharedBank.search")} inputClassName="sm:w-64 lg:w-64" />
      <div className="relative">
        <select
          aria-label={person.param === "student" ? t("sharedBank.students") : t("sharedBank.filterStudent")}
          className={selectClass}
          value={person.value}
          onChange={(event) => apply(person.param, event.target.value)}
        >
          <option value="">{person.param === "student" ? t("sharedBank.choose") : t("sharedBank.allStudents")}</option>
          {person.options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 forced-colors:hidden" />
      </div>
      <div className="relative">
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
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 forced-colors:hidden" />
      </div>
    </div>
  );
}
