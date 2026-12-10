"use server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { claudeAccess } from "@/skillklan/claude/access";
import {
  type AuthorizeParams,
  checkAuthorizeRequest,
  issueCode,
  publicOrigin,
  redirectDenied,
  redirectWithCode,
} from "@/skillklan/claude/oauth";

// «Дозволити» and «Скасувати» on /oauth/authorize. Everything the page checked
// is checked again here: the form's fields come from the browser. Server
// actions only accept a POST from Job's own origin (Next.js), and the page
// cannot be framed (X-Frame-Options: DENY, next.config.mjs), so another site
// cannot press «Дозволити» for the student.

const FIELDS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;

function paramsFrom(form: FormData): AuthorizeParams {
  const params: AuthorizeParams = {};
  for (const name of FIELDS) {
    const value = form.get(name);
    if (typeof value === "string" && value) params[name] = value;
  }
  return params;
}

// Back to the page with the same request: it shows what is wrong (signed
// out, no access, a bad request) — the action itself never explains.
function backToPage(params: AuthorizeParams): never {
  const query = new URLSearchParams(params as Record<string, string>);
  redirect(`/oauth/authorize?${query}`);
}

async function decide(form: FormData, allow: boolean): Promise<never> {
  const params = paramsFrom(form);
  const origin = publicOrigin();
  if (!origin) backToPage(params);
  const check = await checkAuthorizeRequest(params, origin);
  if (!check.ok) {
    if ("redirectTo" in check) redirect(check.redirectTo);
    backToPage(params);
  }
  if (!allow) redirect(redirectDenied(check.request));

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || (await claudeAccess(userId)) !== "allowed") backToPage(params);

  const code = await issueCode(userId, check.request);
  redirect(redirectWithCode(check.request, code));
}

export async function allowClaude(form: FormData): Promise<never> {
  return decide(form, true);
}

export async function denyClaude(form: FormData): Promise<never> {
  return decide(form, false);
}
