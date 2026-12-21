// Back to the cabinet (owner 2026-10-18, D72): SkillKlan Job now opens in the
// cabinet's own tab (D71), and the menu has «Кабінет» to go back in one click
// however many pages were opened here. The address is the server's
// CABINET_URL — the same one the sign-in from the cabinet trusts.
//
// Only an http(s) address is a link; anything else (unset in development, a
// typo, «javascript:…») — no menu item.
export function cabinetLink(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.CABINET_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

// Sign in to SkillKlan Job (owner 2026-12-21, D217 «А + В»): the cabinet's
// /job page signs people in to the cabinet if they are not yet (its sign-in
// page then says it will open Job) and comes straight back here with a
// one-time code. One address for the sign-in button and for a session that
// ran out.
export const CABINET_JOB_ENTRY_PATH = "/job";

export function cabinetJobEntryLink(env: Record<string, string | undefined> = process.env): string | null {
  const base = cabinetLink(env);
  return base ? new URL(CABINET_JOB_ENTRY_PATH, base).href : null;
}

// Where signing out lands: the sign-in page with this flag stays put, or the
// cabinet (still signed in) would sign the person straight back in (D217).
export const SIGNED_OUT_PARAM = "signedout";
export const SIGNED_OUT_PATH = `/signin?${SIGNED_OUT_PARAM}=1`;

// Architecture review: the flag in the address only stops the instant bounce.
// A new visit, another tab or «Back» would hop through a still signed-in
// cabinet and let the next person on a shared computer in with no click. So
// signing out also leaves this cookie on SkillKlan Job (HttpOnly, at most one
// session long); /signin stays put while it is there, and a sign-in from the
// cabinet (/auth/cabinet) clears it.
export const SIGNED_OUT_COOKIE = "sk_signed_out";
