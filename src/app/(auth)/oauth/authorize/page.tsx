import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { getTranslations } from "@/i18n/server";
import { cabinetLink } from "@/skillklan/cabinetLink";
import { claudeAccess } from "@/skillklan/claude/access";
import { type AuthorizeParams, checkAuthorizeRequest, publicOrigin } from "@/skillklan/claude/oauth";
import { allowClaude, denyClaude } from "./actions";

// «Claude просить доступ до вашого Job» — where the student allows their own
// Claude in (owner 2026-12-10, D189; src/skillklan/claude/oauth.ts). Outside
// the dashboard and its middleware: the page asks auth() itself, and a
// signed-out student is sent to the cabinet, the only way into Job.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.claudeConnect");
  return { title: t("title"), robots: { index: false } };
}

type Search = Record<string, string | string[] | undefined>;

const PARAMS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;

function paramsFrom(search: Search): AuthorizeParams {
  const params: AuthorizeParams = {};
  for (const name of PARAMS) {
    const value = search[name];
    if (typeof value === "string" && value) params[name] = value;
  }
  return params;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md px-4">
      <div className="mb-8 text-center">
        <p className="text-3xl font-bold tracking-tight">SkillKlan Job</p>
      </div>
      <div className="rounded-xl border bg-card p-6 shadow-xs">
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Search> }) {
  const t = await getTranslations("auth.claudeConnect");
  const params = paramsFrom(await searchParams);
  const problem = (key: "badRequest" | "switchedOff" | "noAccess" | "unavailable") => (
    <Card title={t("errorTitle")}>
      <p role="alert" className="mt-2 text-sm text-muted-foreground">{t(key)}</p>
    </Card>
  );

  const origin = publicOrigin();
  if (!origin) return problem("unavailable");
  const check = await checkAuthorizeRequest(params, origin);
  if (!check.ok) {
    if ("redirectTo" in check) redirect(check.redirectTo);
    return problem("badRequest");
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    const cabinet = cabinetLink();
    return (
      <Card title={t("signInTitle")}>
        <p className="mt-2 text-sm text-muted-foreground">{t("signInBody")}</p>
        {cabinet && (
          <Button asChild className="mt-6 w-full">
            <a href={cabinet}>{(await getTranslations("auth"))("openCabinet")}</a>
          </Button>
        )}
      </Card>
    );
  }

  const access = await claudeAccess(userId);
  if (access !== "allowed") return problem(access);

  const { request } = check;
  return (
    <Card title={t("title")}>
      <p className="mt-3 text-sm">{t("signedInAs", { name: session.user.name ?? session.user.email ?? "" })}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        <li>{t("canRead")}</li>
        <li>{t("canWrite")}</li>
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">{t("cannot")}</p>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("client", { name: request.clientName, host: new URL(request.redirectUri).host })}
      </p>
      <form action={allowClaude} className="mt-6 flex justify-end gap-2">
        {PARAMS.map((name) =>
          params[name] ? <input key={name} type="hidden" name={name} value={params[name]} /> : null,
        )}
        <Button type="submit" variant="outline" formAction={denyClaude}>
          {t("deny")}
        </Button>
        <Button type="submit">{t("allow")}</Button>
      </form>
    </Card>
  );
}
