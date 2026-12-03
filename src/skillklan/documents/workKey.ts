import "server-only";
import { createHash } from "crypto";
import * as Y from "yjs";

// A fingerprint of a document's WORK — its text, structure and formatting — that
// ignores comments (D146: «змінено після здачі» means the work changed). A comment
// is a mark in the same Y.Doc (CommentMark, named "comment"); y-prosemirror stores a
// mark that may overlap (`excludes: ""`) under «comment--<hash>», one key per
// thread — every such key is left out; everything else — a word, a heading, bold — counts. Taken from the stored
// state; the same content gives the same key whatever the edit history.
//
// The editor keeps the document in Collaboration's «default» fragment.
const FIELD = "default";
const COMMENT = "comment";

type Node = { n: string; a: Record<string, unknown>; c: Node[] } | { t: string; a?: Record<string, unknown> }[];

function textRuns(text: Y.XmlText): { t: string; a?: Record<string, unknown> }[] {
  const runs: { t: string; a?: Record<string, unknown> }[] = [];
  for (const op of text.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]) {
    if (typeof op.insert !== "string") continue;
    const rest = Object.fromEntries(
      Object.entries(op.attributes ?? {}).filter(([key]) => key !== COMMENT && !key.startsWith(`${COMMENT}--`)),
    );
    const a = Object.keys(rest).length ? sorted(rest) : undefined;
    const last = runs.at(-1);
    // A comment split the run in two; without it they are one.
    if (last && JSON.stringify(last.a) === JSON.stringify(a)) last.t += op.insert;
    else runs.push(a ? { t: op.insert, a } : { t: op.insert });
  }
  return runs;
}

function sorted(o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
}

function nodes(parent: Y.XmlFragment | Y.XmlElement): Node[] {
  return parent.toArray().map((child) =>
    child instanceof Y.XmlText
      ? textRuns(child)
      : child instanceof Y.XmlElement
        ? { n: child.nodeName, a: sorted(child.getAttributes()), c: nodes(child) }
        : [],
  );
}

export function workKey(state: Uint8Array | null | undefined): string {
  const doc = new Y.Doc();
  try {
    if (state && state.length > 0) Y.applyUpdate(doc, state);
    return createHash("sha256").update(JSON.stringify(nodes(doc.getXmlFragment(FIELD)))).digest("hex");
  } finally {
    doc.destroy();
  }
}
