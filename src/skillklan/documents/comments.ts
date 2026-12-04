import "server-only";
import prisma from "@/lib/db";

// Comments on a shared document (owner 2026-12-02, D134–D137), as the editor's
// panel shows them to one participant. Who may do what is checked by the
// actions (src/actions/document-comment.actions.ts); here — the shape and the
// limits.

export const COMMENT_MAX = 2000;
export const QUOTE_MAX = 300;
// A thread's id is made by the browser that starts it (the editor marks the
// fragment with it at once); only a v4 UUID is taken.
// A BPMN element's id as bpmn-js makes it, or as a .bpmn file may carry it: an
// XML name without a colon (NCName), kept short.
export const ELEMENT_ID = /^[A-Za-z_][A-Za-z0-9_.-]{0,99}$/;

export const COMMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type CommentView = {
  id: string;
  authorName: string;
  body: string;
  deleted: boolean;
  mine: boolean;
  createdAt: Date;
};

export type ThreadView = CommentView & {
  quote: string | null;
  // A schema's thread: the element it is about (D163).
  elementId: string | null;
  resolved: boolean;
  replies: CommentView[];
};

export function cleanBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const body = raw.replace(/\r\n/g, "\n").trim();
  return body.length >= 1 && body.length <= COMMENT_MAX ? body : null;
}

export function cleanQuote(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const quote = raw.replace(/\s+/g, " ").trim();
  return quote ? quote.slice(0, QUOTE_MAX) : null;
}

export async function loadThreads(documentId: string, viewer: number): Promise<ThreadView[]> {
  const rows = await prisma.sharedDocumentComment.findMany({
    where: { documentId },
    orderBy: { createdAt: "asc" },
  });
  const view = (row: (typeof rows)[number]): CommentView => ({
    id: row.id,
    authorName: row.authorName,
    body: row.deletedAt ? "" : row.body,
    deleted: row.deletedAt !== null,
    mine: row.authorCabinetId === viewer,
    createdAt: row.createdAt,
  });
  return rows
    .filter((row) => row.threadId === null)
    .map((root) => ({
      ...view(root),
      quote: root.quote,
      elementId: root.elementId,
      resolved: root.resolvedAt !== null,
      replies: rows.filter((row) => row.threadId === root.id).map(view),
    }));
}
