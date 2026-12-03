import "server-only";
import prisma from "@/lib/db";
import { isFeatureOff } from "@/skillklan/featureFlags";
import type { HomeworkState, HomeworkView, PlanItemView } from "./tree";

// A homework's document with the work and its hand-ins (owner 2026-12-03,
// D141–D148), as the plan shows them. The tag is never stored: «work» — there is
// a document; otherwise the newest hand-in row (submitted / accepted / returned).
//   · the student sees their own document and «Здати завдання» while it is not
//     waiting or accepted — only if the document is attached to a mentor (D147);
//   · a viewer of a student's plan (mentor, admin, QA moderator) sees the tag; the
//     document and «Прийнято / На доопрацювання» only if they are attached to it
//     as a mentor (D148: the admin and the QA moderator see the tag only);
//   · «змінено після здачі» — the document changed after the newest hand-in (D146);
//   · the «Документи» switch off — no homework part at all.

export const SUBMISSION_STATES = ["submitted", "accepted", "returned"] as const;
export type SubmissionState = (typeof SUBMISSION_STATES)[number];

type Seen = { as: "student" } | { as: "viewer"; viewer: number };

type DocRow = {
  id: string;
  planItemId: string | null;
  updatedAt: Date;
  mentors: { mentorCabinetId: number }[];
  submissions: { state: string; createdAt: Date }[];
};

// The newest hand-in row of a document, if any.
export function latestSubmission(doc: Pick<DocRow, "submissions">) {
  return doc.submissions[0] ?? null;
}

export function homeworkView(doc: DocRow | null, seen: Seen): HomeworkView {
  const none: HomeworkView = {
    state: "none",
    documentId: null,
    submittedAt: null,
    changedAfterSubmit: false,
    hasMentor: false,
    canSubmit: false,
    canReview: false,
  };
  if (!doc) return none;
  const latest = latestSubmission(doc);
  const state: HomeworkState = latest ? (latest.state as SubmissionState) : "work";
  const handedIn = doc.submissions.find((s) => s.state === "submitted") ?? null;
  const hasMentor = doc.mentors.length > 0;
  const attached = seen.as === "viewer" && doc.mentors.some((m) => m.mentorCabinetId === seen.viewer);
  return {
    state,
    documentId: seen.as === "student" || attached ? doc.id : null,
    submittedAt: handedIn?.createdAt ?? null,
    changedAfterSubmit: state === "submitted" && handedIn !== null && doc.updatedAt > handedIn.createdAt,
    hasMentor,
    canSubmit: seen.as === "student" && hasMentor && (state === "work" || state === "returned"),
    canReview: attached && (state === "submitted" || state === "accepted"),
  };
}

function homeworkIds(nodes: PlanItemView[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind === "homework") out.push(n.id);
    homeworkIds(n.children, out);
  }
  return out;
}

function attach(nodes: PlanItemView[], views: Map<string, HomeworkView>): PlanItemView[] {
  return nodes.map((n) => ({
    ...n,
    ...(n.kind === "homework" ? { homework: views.get(n.id) } : {}),
    children: attach(n.children, views),
  }));
}

export const DOC_SELECT = {
  id: true,
  planItemId: true,
  updatedAt: true,
  mentors: { select: { mentorCabinetId: true } },
  submissions: { select: { state: true, createdAt: true }, orderBy: { createdAt: "desc" as const } },
};

// Adds the homework part to every homework of these plans — nothing when the
// «Документи» switch is off.
export async function withHomework<P extends { modules: PlanItemView[] }>(plans: P[], seen: Seen): Promise<P[]> {
  if (plans.length === 0 || (await isFeatureOff("documents"))) return plans;
  const ids = plans.flatMap((p) => homeworkIds(p.modules));
  if (ids.length === 0) return plans;
  const docs = await prisma.sharedDocument.findMany({ where: { planItemId: { in: ids } }, select: DOC_SELECT });
  const byItem = new Map(docs.map((d) => [d.planItemId as string, d]));
  const views = new Map(ids.map((id) => [id, homeworkView(byItem.get(id) ?? null, seen)]));
  return plans.map((p) => ({ ...p, modules: attach(p.modules, views) }));
}
