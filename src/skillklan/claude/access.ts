import "server-only";
import prisma from "@/lib/db";
import { recheckCabinetAccess } from "@/skillklan/accessRecheck";
import { isDevPasswordLoginEnabled } from "@/skillklan/devPasswordLogin";
import { isFeatureOff } from "@/skillklan/featureFlags";

export type ClaudeAccess = "allowed" | "switchedOff" | "noAccess";

// May this person's Claude act in SkillKlan Job right now? Asked on every MCP
// call and every token refresh, not once at connection time: an excluded
// student loses Job within 5 minutes (rules §3.4), and the same must hold for
// their Claude. The cabinet answer is the one the session uses, shared for 30
// seconds (src/skillklan/accessRecheck.ts); no answer, an error and a timeout
// all mean no (fail closed, D50).
export async function claudeAccess(userId: string): Promise<ClaudeAccess> {
  if (await isFeatureOff("claude")) return "switchedOff";
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { cabinetUserId: true },
  });
  if (!user) return "noAccess";
  // No cabinet person: a dev-only password account, a way in nowhere else.
  if (user.cabinetUserId == null) return isDevPasswordLoginEnabled() ? "allowed" : "noAccess";
  const { allowed } = await recheckCabinetAccess(user.cabinetUserId);
  return allowed ? "allowed" : "noAccess";
}

// At most this many tool calls a minute per student: Claude in a loop must not
// take the server down for everybody. Kept on globalThis — one per process,
// whatever bundle asks.
export const CALLS_PER_MINUTE = 60;

declare const globalThis: { skillklanClaudeCalls?: Map<string, number[]> } & typeof global;
const calls = (globalThis.skillklanClaudeCalls ??= new Map());

export function takeCall(userId: string, now = Date.now()): boolean {
  const recent = (calls.get(userId) ?? []).filter((t: number) => now - t < 60_000);
  if (recent.length >= CALLS_PER_MINUTE) {
    calls.set(userId, recent);
    return false;
  }
  recent.push(now);
  calls.set(userId, recent);
  return true;
}
