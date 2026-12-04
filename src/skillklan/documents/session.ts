import "server-only";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { isFeatureOff } from "@/skillklan/featureFlags";
import { type DocumentRole, documentRole, findDocument } from "./access";
import { STREAM_MAX_MS, type DocumentKind } from "./protocol";

// The person behind a request to a shared document, and whether they may have
// it. The stream asks the backend afresh each time it opens (every
// STREAM_MAX_MS at most); a POST reuses that answer for as long — so edits do
// not ask the backend per keystroke, and a revoked person is still out within
// 5 minutes (STREAM_MAX_MS plus the 30 s a backend answer is shared).

export type DocumentViewer = { userId: string; cabinetId: number; name: string };

export type OpenedDocument =
  | { ok: true; viewer: DocumentViewer; role: DocumentRole; title: string; kind: DocumentKind; studentCabinetId: number }
  | { ok: false; status: 401 | 404 };

export const GRANT_MS = STREAM_MAX_MS;

type Grant = { role: DocumentRole; checkedAt: number };
declare const globalThis: { skillklanDocumentGrants?: Map<string, Grant> } & typeof global;
const grants = (globalThis.skillklanDocumentGrants ??= new Map());

// The signed-in person with a cabinet account; a dev-only password account has
// none and opens no document.
export async function currentViewer(): Promise<DocumentViewer | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { cabinetUserId: true, name: true } });
  if (!user?.cabinetUserId) return null;
  return { userId, cabinetId: user.cabinetUserId, name: user.name || session.user?.name || "" };
}

// `fresh` — ask the backend now (opening the page or the stream); otherwise a
// grant younger than GRANT_MS will do. Not found and not allowed look the same
// (404): an id says nothing about whose document it is.
export async function openDocument(id: unknown, { fresh }: { fresh: boolean }): Promise<OpenedDocument> {
  if (await isFeatureOff("documents")) return { ok: false, status: 404 };
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, status: 401 };
  const doc = await findDocument(id);
  if (!doc) return { ok: false, status: 404 };

  const now = Date.now();
  for (const [k, g] of grants) if (now - g.checkedAt >= GRANT_MS) grants.delete(k);
  const key = `${viewer.userId}:${doc.id}`;
  let role: DocumentRole | null;
  const grant = grants.get(key);
  if (!fresh && grant && now - grant.checkedAt < GRANT_MS) {
    role = grant.role;
  } else {
    role = await documentRole(viewer.cabinetId, doc);
    if (role) grants.set(key, { role, checkedAt: now });
    else grants.delete(key);
  }
  if (!role) return { ok: false, status: 404 };
  return { ok: true, viewer, role, title: doc.title, kind: doc.kind, studentCabinetId: doc.studentCabinetId };
}

// A request from a page of another site (app. and jobs. are one site for the
// cookie, so SameSite alone does not stop it) is refused.
export function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin";
}
