"use server";
import prisma from "@/lib/db";
import { getTranslations } from "@/i18n/server";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { openDocument } from "@/skillklan/documents/session";
import { documentHub } from "@/skillklan/documents/server";
import {
  COMMENT_ID,
  COMMENT_MAX,
  ELEMENT_ID,
  type ThreadView,
  cleanBody,
  cleanQuote,
  loadThreads,
} from "@/skillklan/documents/comments";

// Comments on a shared document (owner 2026-12-02/03, D134–D136, D140):
//   · the mentor and the student both start a thread on a fragment (D134) and
//     both reply (D135);
//   · only a mentor marks a thread «Виправлено» or opens it again (D136);
//   · nobody in the document deletes, not even their own (D140, replaces D137):
//     deleting is the admin's and the QA moderator's, with a confirmation, and
//     comes with their view of documents. No delete action here on purpose — a
//     server action is callable from any browser.
// Who may open the document is the same check as the editor's (session.ts);
// the author is the signed-in person, never something the browser sends.
// Every change tells the others in the document to load the comments again.

type Result<T = undefined> =
  | (T extends undefined ? { success: true } : { success: true; data: T })
  | { success: false; message: string };

type Opened = Extract<Awaited<ReturnType<typeof openDocument>>, { ok: true }>;

async function open(documentId: unknown): Promise<{ ok: true; doc: Opened; id: string } | { ok: false; message: string }> {
  const t = await getTranslations("documents");
  const opened = await openDocument(documentId, { fresh: false });
  if (!opened.ok) {
    if (await isFeatureOff("documents")) return { ok: false, message: t("errors.unavailable") };
    return { ok: false, message: t(opened.status === 401 ? "errors.signedOut" : "errors.notFound") };
  }
  return { ok: true, doc: opened, id: documentId as string };
}

function changed(documentId: string) {
  documentHub.notify(documentId, { type: "comments" });
}

export async function listDocumentComments(documentId: unknown): Promise<Result<ThreadView[]>> {
  const opened = await open(documentId);
  if (!opened.ok) return { success: false, message: opened.message };
  return { success: true, data: await loadThreads(opened.id, opened.doc.viewer.cabinetId) };
}

// A new thread on a fragment. `id` is the one the editor marked the fragment
// with; `quote` — the fragment's text, for context. On a BPMN schema (D163) a
// thread is an element's: `elementId` is its BPMN id and `quote` its name; a
// text's thread is never an element's.
export async function startCommentThread(
  documentId: unknown,
  id: unknown,
  rawBody: unknown,
  rawQuote: unknown,
  rawElementId?: unknown,
): Promise<Result> {
  const t = await getTranslations("documents");
  const opened = await open(documentId);
  if (!opened.ok) return { success: false, message: opened.message };
  const onSchema = opened.doc.kind === "bpmn";
  const elementId = typeof rawElementId === "string" && ELEMENT_ID.test(rawElementId) ? rawElementId : null;
  if (onSchema && !elementId) return { success: false, message: t("comments.errors.pickElement") };
  if (!onSchema && rawElementId !== undefined) return { success: false, message: t("errors.saveFailed") };
  const body = cleanBody(rawBody);
  if (!body) return { success: false, message: t("comments.errors.invalidBody", { max: COMMENT_MAX }) };
  if (typeof id !== "string" || !COMMENT_ID.test(id)) return { success: false, message: t("errors.saveFailed") };
  try {
    await prisma.sharedDocumentComment.create({
      data: {
        id,
        documentId: opened.id,
        authorCabinetId: opened.doc.viewer.cabinetId,
        authorName: opened.doc.viewer.name,
        body,
        quote: cleanQuote(rawQuote),
        elementId,
      },
    });
  } catch {
    return { success: false, message: t("errors.saveFailed") };
  }
  changed(opened.id);
  return { success: true };
}

export async function replyToComment(documentId: unknown, threadId: unknown, rawBody: unknown): Promise<Result> {
  const t = await getTranslations("documents");
  const opened = await open(documentId);
  if (!opened.ok) return { success: false, message: opened.message };
  const body = cleanBody(rawBody);
  if (!body) return { success: false, message: t("comments.errors.invalidBody", { max: COMMENT_MAX }) };
  const thread = typeof threadId === "string" ? await findThread(opened.id, threadId) : null;
  if (!thread) return { success: false, message: t("comments.errors.notFound") };
  try {
    await prisma.sharedDocumentComment.create({
      data: {
        id: crypto.randomUUID(),
        documentId: opened.id,
        threadId: thread.id,
        authorCabinetId: opened.doc.viewer.cabinetId,
        authorName: opened.doc.viewer.name,
        body,
      },
    });
  } catch {
    return { success: false, message: t("errors.saveFailed") };
  }
  changed(opened.id);
  return { success: true };
}

// «Виправлено» (resolved: true) or back open — a mentor only (D136).
export async function setCommentResolved(documentId: unknown, threadId: unknown, resolved: unknown): Promise<Result> {
  const t = await getTranslations("documents");
  const opened = await open(documentId);
  if (!opened.ok) return { success: false, message: opened.message };
  if (opened.doc.role !== "mentor") return { success: false, message: t("comments.errors.mentorOnly") };
  if (typeof resolved !== "boolean") return { success: false, message: t("errors.saveFailed") };
  const thread = typeof threadId === "string" ? await findThread(opened.id, threadId) : null;
  if (!thread) return { success: false, message: t("comments.errors.notFound") };
  await prisma.sharedDocumentComment.update({
    where: { id: thread.id },
    data: resolved
      ? { resolvedAt: new Date(), resolvedByCabinetId: opened.doc.viewer.cabinetId }
      : { resolvedAt: null, resolvedByCabinetId: null },
  });
  changed(opened.id);
  return { success: true };
}

async function findThread(documentId: string, threadId: string) {
  return prisma.sharedDocumentComment.findFirst({
    where: { id: threadId, documentId, threadId: null },
    select: { id: true },
  });
}
