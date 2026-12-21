"use client";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n/client";

// The only way into SkillKlan Job: through the SkillKlan cabinet. There is no
// password to type here: «Sign in» goes to the cabinet's /job, which brings
// people straight back (D217). Shown when the automatic hop did not happen —
// a failed sign-in (said plainly) or right after signing out.
export default function CabinetSignin({
  cabinetUrl,
  failed,
  signedOut = false,
  cabinetHomeUrl = null,
}: {
  cabinetUrl: string | null;
  failed: boolean;
  signedOut?: boolean;
  // After signing out: a way to the cabinet itself («Sign in» comes back here).
  cabinetHomeUrl?: string | null;
}) {
  const t = useTranslations("auth");
  return (
    <div className="mx-auto w-full max-w-md px-4">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold tracking-tight">SkillKlan Job</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("tagline")}</p>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-xs">
        <h2 className="text-xl font-semibold">{t("heading")}</h2>
        {signedOut && !failed && (
          <p role="status" className="mt-2 text-sm font-medium">
            {t("signedOut")}
          </p>
        )}
        <p className="mt-2 text-sm text-muted-foreground">{t("body")}</p>
        {failed && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {t("failed")}
          </p>
        )}
        {cabinetUrl && (
          <Button asChild className="mt-6 w-full">
            <a href={cabinetUrl}>{t("signIn")}</a>
          </Button>
        )}
        {cabinetHomeUrl && (
          <Button asChild variant="outline" className="mt-3 w-full">
            <a href={cabinetHomeUrl}>{t("openCabinet")}</a>
          </Button>
        )}
      </div>
    </div>
  );
}
