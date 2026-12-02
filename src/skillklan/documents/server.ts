import "server-only";
import prisma from "@/lib/db";
import { createDocumentHub, type DocumentHub, type DocumentStore } from "./hub";

// The one hub of this process (see ./hub.ts), with the database behind it.
const store: DocumentStore = {
  async load(id) {
    const row = await prisma.sharedDocument.findUnique({ where: { id }, select: { state: true } });
    return row?.state ? new Uint8Array(row.state) : null;
  },
  async save(id, state) {
    // updateMany: a document removed meanwhile is nothing to save, not an error
    // to retry forever.
    await prisma.sharedDocument.updateMany({ where: { id }, data: { state: Buffer.from(state) } });
  },
};

declare const globalThis: { skillklanDocumentHub?: DocumentHub } & typeof global;

export const documentHub: DocumentHub = (globalThis.skillklanDocumentHub ??= createDocumentHub(store));
