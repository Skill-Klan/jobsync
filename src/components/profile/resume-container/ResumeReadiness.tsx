"use client";
import { useMemo } from "react";
import { Progress } from "@/components/ui/progress";
import { useTranslations } from "@/i18n/client";
import type { Resume } from "@/models/profile.model";
import { MIN_SKILLS, resumeReadiness } from "@/lib/resumeReadiness";

// «Резюме готове на N %» and what is still missing (resume builder R2b).
export function ResumeReadiness({ resume }: { resume: Resume }) {
  const t = useTranslations("profile");
  const { percent, missing } = useMemo(() => resumeReadiness(resume), [resume]);
  return (
    <section aria-label={t("readiness.title")} className="mb-3 rounded-lg border bg-card p-3">
      <p className="text-sm font-medium">{t("readiness.percent", { percent })}</p>
      <Progress value={percent} className="mt-2 h-2" aria-label={t("readiness.title")} />
      {missing.length > 0 ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">{t("readiness.missingLead")}</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">
            {missing.map((part) => (
              <li key={part}>{t(`readiness.parts.${part}`, { min: MIN_SKILLS })}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{t("readiness.complete")}</p>
      )}
    </section>
  );
}
