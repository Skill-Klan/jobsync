"use client";
import { useTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";

// «Кабінет | Job» (owner 2026-12-21, D217 «А + В»): the same switcher, in the
// same place, as at the top of the cabinet's menu — so both read as one
// SkillKlan platform. «Job» is where you are; «Кабінет» goes back there in
// this same tab (D72), its address from the server (cabinetLink).
// Other props (e.g. SheetClose's onClick in the phone menu) go to the group.
export default function AppSwitcher({
  cabinetUrl,
  className,
  ...rest
}: { cabinetUrl: string } & React.HTMLAttributes<HTMLDivElement>) {
  const t = useTranslations("nav");
  const item = "flex min-h-11 flex-1 items-center justify-center rounded-md px-2 text-sm font-semibold";
  return (
    <div {...rest} role="group" aria-label={t("products")} className={cn("flex rounded-lg border bg-muted/40 p-[3px]", className)}>
      <a href={cabinetUrl} className={cn(item, "text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
        {t("cabinet")}
      </a>
      <span aria-current="page" className={cn(item, "bg-primary text-primary-foreground")}>
        {t("job")}
      </span>
    </div>
  );
}
