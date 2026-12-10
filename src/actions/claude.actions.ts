"use server";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { disconnect, listConnections } from "@/skillklan/claude/oauth";
import { requireUser } from "./shared";

// Settings → «Claude»: the student's own connections and «Відʼєднати». Only
// their own — every query is bound to the signed-in user. Refuses while the
// `claude` switch is off, like every other part behind a switch — except
// «Відʼєднати», which only takes access away.

export type ClaudeConnectionView = {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export async function listClaudeConnections(): Promise<
  { ok: true; connections: ClaudeConnectionView[] } | { ok: false }
> {
  try {
    if (await isFeatureOff("claude")) return { ok: false };
    const user = await requireUser();
    const connections = await listConnections(user.id);
    return {
      ok: true,
      connections: connections.map((c) => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt.toISOString(),
        lastUsedAt: c.lastUsedAt?.toISOString() ?? null,
      })),
    };
  } catch (error) {
    console.error("[claude] list connections failed", error);
    return { ok: false };
  }
}

export async function disconnectClaude(connectionId: string): Promise<{ ok: boolean }> {
  try {
    if (typeof connectionId !== "string" || !connectionId) return { ok: false };
    // Not behind the switch: ending a connection only takes access away.
    const user = await requireUser();
    return { ok: await disconnect(user.id, connectionId) };
  } catch (error) {
    console.error("[claude] disconnect failed", error);
    return { ok: false };
  }
}
