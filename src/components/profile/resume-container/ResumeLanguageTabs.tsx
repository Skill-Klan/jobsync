"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2 } from "lucide-react";
import type { Resume } from "@/models/profile.model";
import { RESUME_LANGUAGES, coerceResumeLang, type ResumeLang } from "@/models/resumeLanguage.model";
import { createResumeTranslation, setResumeLanguage } from "@/actions/profile.actions";
import { Button } from "../../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../ui/dropdown-menu";
import { toastError, toastSuccess } from "@/lib/toast";
import { useTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";

const RESUME_PATH = "/dashboard/profile/resume/";

// Resume builder R7 (D179, «А1, вкладки UA/EN»): one resume, a tab for each
// language. A language not made yet is «+ English» / «+ Українська», which
// makes that version; until then the resume's own language can be changed.
export function ResumeLanguageTabs({ resume }: { resume: Resume }) {
  const t = useTranslations("profile");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const lang = coerceResumeLang(resume.language);
  const pairOf = resume.translation ?? resume.translationOf ?? null;
  const pair = pairOf ? { id: pairOf.id, language: coerceResumeLang(pairOf.language) } : null;

  const make = async () => {
    if (!resume.id || busy) return;
    setBusy(true);
    const result = await createResumeTranslation(resume.id);
    setBusy(false);
    if (!result?.success) {
      toastError(result?.message ?? t("resumeLanguage.errors.translationFailed"));
      return;
    }
    toastSuccess(t("resumeLanguage.created"));
    router.push(`${RESUME_PATH}${result.data.id}`);
  };

  const changeTo = async (value: string) => {
    const next = coerceResumeLang(value);
    if (!resume.id || next === lang) return;
    const result = await setResumeLanguage(resume.id, next);
    if (!result?.success) {
      toastError(result?.message ?? t("resumeLanguage.errors.languageFailed"));
      return;
    }
    router.refresh();
  };

  const tab = (l: ResumeLang) => {
    const label = t(`resumeLanguage.short.${l}`);
    if (l === lang) {
      const current = (
        <span className="inline-flex items-center gap-0.5">
          {label}
          {!pair && <ChevronDown className="h-3 w-3" aria-hidden />}
        </span>
      );
      const className = "h-7 rounded-none border-0 bg-primary px-2.5 text-primary-foreground hover:bg-primary/90";
      // On its own, the resume's language is still the person's to set.
      return pair ? (
        <Button key={l} role="tab" aria-selected size="sm" className={className} title={t(`resumeLanguage.name.${l}`)}>
          {current}
        </Button>
      ) : (
        <DropdownMenu key={l}>
          <DropdownMenuTrigger asChild>
            <Button role="tab" aria-selected size="sm" className={className} title={t(`resumeLanguage.name.${l}`)}>
              {current}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>{t("resumeLanguage.written")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={lang} onValueChange={changeTo}>
              {RESUME_LANGUAGES.map((o) => (
                <DropdownMenuRadioItem key={o} value={o} className="cursor-pointer">
                  {t(`resumeLanguage.name.${o}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    if (pair && pair.language === l) {
      return (
        <Button
          key={l}
          role="tab"
          aria-selected={false}
          size="sm"
          variant="ghost"
          className="h-7 rounded-none px-2.5"
          title={t(`resumeLanguage.name.${l}`)}
          onClick={() => router.push(`${RESUME_PATH}${pair.id}`)}
        >
          {label}
        </Button>
      );
    }
    return (
      <Button
        key={l}
        size="sm"
        variant="ghost"
        className="h-7 rounded-none px-2.5 text-muted-foreground"
        title={t(`resumeLanguage.addTitle.${l}`)}
        disabled={busy}
        onClick={make}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-label={t("resumeLanguage.adding")} /> : t(`resumeLanguage.add.${l}`)}
      </Button>
    );
  };

  return (
    <div
      role="tablist"
      aria-label={t("resumeLanguage.tabsLabel")}
      className={cn("inline-flex shrink-0 overflow-hidden rounded-md border text-xs")}
    >
      {(["uk", "en"] as const).map(tab)}
    </div>
  );
}

export function ResumeOriginalHint({ lines, language }: { lines: string[]; language: unknown }) {
  const t = useTranslations("profile");
  return (
    <div
      data-testid="resume-original"
      className="mb-2 rounded-md border border-dashed bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
    >
      <p className="mb-1 font-medium">
        {t("resumeLanguage.original", { lang: t(`resumeLanguage.short.${coerceResumeLang(language)}`) })}
      </p>
      {lines.map((line, i) => (
        <p key={i} className="whitespace-pre-line">
          {line}
        </p>
      ))}
    </div>
  );
}
