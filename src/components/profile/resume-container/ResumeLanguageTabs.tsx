"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Languages, Loader2 } from "lucide-react";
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

const RESUME_PATH = "/dashboard/profile/resume/";
const ORDER: readonly ResumeLang[] = ["uk", "en"];

// The resume and its version in the other language, if any.
export function resumePair(resume: Resume) {
  const lang = coerceResumeLang(resume.language);
  const other = resume.translation ?? resume.translationOf ?? null;
  return { lang, pair: other ? { id: other.id, language: coerceResumeLang(other.language) } : null };
}

// Resume builder R7 (D179, «А1, вкладки UA/EN»): one resume, a link for each
// language in its header — the current one marked, the other one opening its
// version. A language not made yet is «+ English» / «+ Українська», which
// makes that version; until then a separate button changes the language the
// resume itself is written in (every resume before R7 counts as English).
export function ResumeLanguageTabs({ resume }: { resume: Resume }) {
  const t = useTranslations("profile");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const { lang, pair } = resumePair(resume);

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
    if (!resume.id || next === lang || changing) return;
    setChanging(true);
    const result = await setResumeLanguage(resume.id, next);
    setChanging(false);
    if (!result?.success) {
      toastError(result?.message ?? t("resumeLanguage.errors.languageFailed"));
      return;
    }
    toastSuccess(t("resumeLanguage.changed", { lang: t(`resumeLanguage.name.${next}`) }));
    router.refresh();
  };

  const item = (l: ResumeLang) => {
    const label = t(`resumeLanguage.short.${l}`);
    const name = t(`resumeLanguage.name.${l}`);
    const base = "inline-flex h-7 items-center px-2.5 text-xs font-medium";
    if (l === lang) {
      return (
        <span key={l} aria-current="page" title={name} className={`${base} bg-primary text-primary-foreground`}>
          {label}
        </span>
      );
    }
    if (pair && pair.language === l) {
      return (
        <Link key={l} href={`${RESUME_PATH}${pair.id}`} title={name} className={`${base} hover:bg-muted`}>
          {label}
        </Link>
      );
    }
    return (
      <button
        key={l}
        type="button"
        className={`${base} text-foreground/80 hover:bg-muted disabled:opacity-60`}
        title={t(`resumeLanguage.addTitle.${l}`)}
        aria-busy={busy}
        disabled={busy}
        onClick={make}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : t(`resumeLanguage.add.${l}`)}
        {busy && <span className="sr-only">{t("resumeLanguage.adding")}</span>}
      </button>
    );
  };

  return (
    <div className="inline-flex shrink-0 items-center gap-1">
      <nav aria-label={t("resumeLanguage.tabsLabel")} className="inline-flex overflow-hidden rounded-md border">
        {ORDER.map(item)}
      </nav>
      {/* On its own, the resume's language is still the person's to set. */}
      {!pair && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0"
              aria-label={t("resumeLanguage.change")}
              title={t("resumeLanguage.change")}
              disabled={changing}
            >
              {changing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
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
      )}
    </div>
  );
}

// On the other-language version: what it is and what to do, until the person
// leaves it — the toast after «+ English» is gone in seconds (UI review of R7).
export function ResumeTranslationNote({ resume, originalTitle }: { resume: Resume; originalTitle?: string }) {
  const t = useTranslations("profile");
  const { lang } = resumePair(resume);
  if (!resume.translationOfId) return null;
  return (
    <div role="note" className="rounded-md border border-dashed bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
      {t("resumeLanguage.note", {
        lang: t(`resumeLanguage.versionName.${lang}`),
        title: originalTitle ?? "",
      })}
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
