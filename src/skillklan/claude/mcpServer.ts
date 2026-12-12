import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { JOB_TOOLS, registerJobTools } from "./tools/jobs";

// What the student's Claude can do in SkillKlan Job (owner 2026-12-10, D189),
// by group. A connection carries the groups the student allowed (its scope,
// ClaudeGrant.scope); a fresh server for each request registers only those.
//
// M1 — "jobs". Resumes and cover letters come in M2; interviews, the shared job
// bank, tasks, activities and the study plan (read only) in M3, each a group
// here with its consent text. Whether an existing connection gets a new group
// on its own or only after the student allows it again is the owner's call
// before M2.
export const GROUPS = {
  jobs: { tools: JOB_TOOLS, register: registerJobTools },
} as const;

export type GroupKey = keyof typeof GROUPS;

export function buildServer(userId: string, scopes: readonly string[]): McpServer {
  const server = new McpServer(
    { name: "skillklan-job", title: "SkillKlan Job", version: "1.0.0" },
    {
      instructions:
        "SkillKlan Job is the student's job-search tracker. Every tool acts on the signed-in student's own data. " +
        "Nothing can be deleted here. Find a job with list_jobs before reading or changing it; " +
        "copy a posting into add_job in full, without summarising it.",
    },
  );
  for (const [key, group] of Object.entries(GROUPS)) {
    if (scopes.includes(key)) group.register(server, userId);
  }
  return server;
}
