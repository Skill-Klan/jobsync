"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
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
  const [studentPickerOpen, setStudentPickerOpen] = useState(false);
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
      <Popover open={studentPickerOpen} onOpenChange={setStudentPickerOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            aria-label={person.param === "student" ? t("sharedBank.students") : t("sharedBank.filterStudent")}
            className="h-10 min-w-0 max-w-full justify-between gap-2 bg-background px-3 font-normal sm:h-8"
          >
            <span className="truncate">
              {person.options.find((option) => option.value === person.value)?.label
                ?? t(person.param === "student" ? "sharedBank.choose" : "sharedBank.allStudents")}
            </span>
            <ChevronDown aria-hidden className="size-4 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 max-w-(--radix-popover-content-available-width) p-0">
          <Command
            label={t("sharedBank.findStudent")}
            filter={(_value, search, keywords) =>
              keywords?.[0]?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) ? 1 : 0
            }
          >
            <CommandInput className="text-base sm:text-sm" placeholder={t("sharedBank.findStudent")} />
            <CommandList className="max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-2.75rem))]">
              <CommandEmpty>{t("sharedBank.noStudentMatch")}</CommandEmpty>
              {[{ value: "", label: t("sharedBank.allStudents") }, ...person.options].map((option) => (
                <CommandItem
                  key={option.value}
                  value={`student:${option.value}`}
                  keywords={[option.label]}
                  onSelect={() => {
                    setStudentPickerOpen(false);
                    if (option.value !== person.value) apply(person.param, option.value);
                  }}
                >
                  <Check aria-hidden className={cn("size-4 shrink-0", option.value !== person.value && "invisible")} />
                  <span>{option.label}</span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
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
