"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { EntryStudent } from "@/actions/plan.actions";

// The bar above a student's plan (owner 2026-12-03, D150 «список + стрілки»): the
// student's name opens the list with a search, ‹ › go to the previous / next one,
// «N з M» says where you are, and «На перевірці: N» — how many of their homeworks
// wait for review. The list is not a column beside the plan: the plan is full width.

function Pending({ count }: { count: number }) {
  const t = useTranslations("plans");
  if (!(count > 0)) return null;
  return (
    <span className="whitespace-nowrap rounded-md bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
      {t("mentor.pending", { count })}
    </span>
  );
}

export default function StudentBar({
  students,
  currentId,
  nameOf,
  onPick,
}: {
  students: EntryStudent[];
  currentId: number | null;
  nameOf: (s: EntryStudent) => string;
  onPick: (s: EntryStudent) => void;
}) {
  const t = useTranslations("plans");
  const [open, setOpen] = useState(false);
  const index = students.findIndex((s) => s.userId === currentId);
  const current = index >= 0 ? students[index] : null;
  const go = (step: number) => {
    const target = students[index + step];
    if (target) onPick(target);
  };

  return (
    <div
      role="group"
      aria-label={t("mentor.student")}
      className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-md border bg-background/95 p-2 backdrop-blur supports-[backdrop-filter]:bg-background/80"
    >
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={t("mentor.prevStudent")} disabled={index <= 0} onClick={() => go(-1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={t("mentor.student")}
            className="h-8 min-w-[14rem] max-w-full justify-between gap-2 font-medium"
          >
            <span className="truncate">{current ? nameOf(current) : t("mentor.pickStudent")}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[20rem] p-0" align="start">
          <Command>
            <CommandInput placeholder={t("mentor.findStudent")} />
            <CommandList>
              <CommandEmpty>{t("mentor.noMatch")}</CommandEmpty>
              {students.map((s) => (
                <CommandItem
                  key={s.userId}
                  value={`${nameOf(s)} ${s.userId}`}
                  onSelect={() => {
                    setOpen(false);
                    if (s.userId !== currentId) onPick(s);
                  }}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Check className={cn("h-4 w-4 shrink-0", s.userId === currentId ? "opacity-100" : "opacity-0")} aria-hidden />
                    <span className="truncate">{nameOf(s)}</span>
                  </span>
                  <Pending count={s.pending} />
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={t("mentor.nextStudent")}
        disabled={index < 0 || index >= students.length - 1}
        onClick={() => go(1)}
      >
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
      {index >= 0 && <span className="text-sm text-muted-foreground">{t("mentor.position", { n: index + 1, total: students.length })}</span>}
      {current && <Pending count={current.pending} />}
    </div>
  );
}
