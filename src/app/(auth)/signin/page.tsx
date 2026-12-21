import { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import CabinetSignin from "@/components/auth/CabinetSignin";
import { isDevPasswordLoginEnabled } from "@/skillklan/devPasswordLogin";
import { cabinetJobEntryLink } from "@/skillklan/cabinetLink";
import { getTranslations } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signinTitle") };
}

// SkillKlan Job has no password sign-in: people come in from the cabinet
// (/auth/cabinet). The upstream form stays for local development only.
//
// D217 (owner 2026-12-21, «А + В»): no session → straight on to the cabinet's
// /job, which signs in there if needed and comes back with a code — a session
// that ran out costs no clicks. This page stays put after a failed sign-in
// (?error=…, so a broken exchange cannot loop) and after signing out
// (?signedout, or the cabinet would sign the person straight back in).
export default async function Signin({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; signedout?: string }>;
}) {
  if (isDevPasswordLoginEnabled()) return <AuthCard mode="signin" />;
  const { error, signedout } = await searchParams;
  const entryUrl = cabinetJobEntryLink();
  const signedOut = signedout !== undefined;
  if (entryUrl && error === undefined && !signedOut) redirect(entryUrl);
  return (
    <CabinetSignin
      cabinetUrl={entryUrl}
      failed={error !== undefined}
      signedOut={signedOut}
    />
  );
}
