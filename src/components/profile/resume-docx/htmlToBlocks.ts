// The rich-text descriptions (summary, experience, education) as plain blocks
// a Word paragraph can carry: paragraphs, bullet and numbered list items and
// sub-headings, each a list of runs that are bold, italic or a line break.
// Plain-text descriptions (the R1 sections) read a line starting with "-", "*"
// or "•" as a bullet, like the PDF does.

export type Run = { text: string; bold?: boolean; italic?: boolean; br?: boolean };
export type Block = {
  kind: "p" | "bullet" | "number" | "h2";
  runs: Run[];
  /** A list item's depth: 0 for a top-level list, 1 for a list inside its item, and so on. */
  level?: number;
  /** Which numbered list an item belongs to — one id per <ol>, so each counts from 1. */
  list?: number;
};

// Numeric constants: the `Node` global is not there in every context.
const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

type Inherited = { bold?: boolean; italic?: boolean };

function inline(node: ChildNode, inherited: Inherited, out: Run[]): void {
  if (node.nodeType === TEXT_NODE) {
    const text = (node.textContent ?? "").replace(/ /g, " ");
    if (text) out.push({ text, ...inherited });
    return;
  }
  if (node.nodeType !== ELEMENT_NODE) return;
  const tag = (node as Element).tagName.toLowerCase();
  if (tag === "br") {
    out.push({ text: "", br: true });
    return;
  }
  const next =
    tag === "strong" || tag === "b"
      ? { ...inherited, bold: true }
      : tag === "em" || tag === "i"
        ? { ...inherited, italic: true }
        : inherited;
  node.childNodes.forEach((child) => inline(child, next, out));
}

const hasText = (runs: Run[]) => runs.some((r) => r.text.trim());

function trimEdges(runs: Run[]): Run[] {
  const out = runs.filter((r) => r.br || r.text);
  while (out.length && out[0].br) out.shift();
  while (out.length && out[out.length - 1].br) out.pop();
  if (out.length && !out[0].br) out[0] = { ...out[0], text: out[0].text.replace(/^\s+/, "") };
  const last = out.length - 1;
  if (last >= 0 && !out[last].br) out[last] = { ...out[last], text: out[last].text.replace(/\s+$/, "") };
  return out;
}

export function htmlToBlocks(html: string | null | undefined): Block[] {
  if (!html || !html.trim()) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: Block[] = [];
  let loose: Run[] = [];

  let lists = 0;
  const push = (kind: Block["kind"], runs: Run[], extra: Pick<Block, "level" | "list"> = {}) => {
    const trimmed = trimEdges(runs);
    if (hasText(trimmed)) blocks.push({ kind, runs: trimmed, ...extra });
  };
  const flush = () => {
    push("p", loose);
    loose = [];
  };

  const list = (el: Element, level: number) => {
    const numbered = el.tagName.toLowerCase() === "ol";
    const id = numbered ? lists++ : undefined;
    Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === "li")
      .forEach((li) => {
        const runs: Run[] = [];
        const nested: Element[] = [];
        li.childNodes.forEach((child) => {
          const t = child.nodeType === ELEMENT_NODE ? (child as Element).tagName.toLowerCase() : "";
          if (t === "ul" || t === "ol") nested.push(child as Element);
          else if (t === "p") {
            if (runs.length) runs.push({ text: "", br: true });
            child.childNodes.forEach((c) => inline(c, {}, runs));
          } else inline(child, {}, runs);
        });
        push(numbered ? "number" : "bullet", runs, numbered ? { level, list: id } : { level });
        nested.forEach((n) => list(n, level + 1));
      });
  };

  const block = (node: ChildNode) => {
    if (node.nodeType !== ELEMENT_NODE) {
      inline(node, {}, loose);
      return;
    }
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === "ul" || tag === "ol") {
      flush();
      list(el, 0);
    } else if (/^h[1-6]$/.test(tag)) {
      flush();
      const runs: Run[] = [];
      el.childNodes.forEach((c) => inline(c, { bold: true }, runs));
      push("h2", runs);
    } else if (tag === "p" || tag === "div" || tag === "blockquote") {
      flush();
      const hasBlocks = Array.from(el.children).some((c) =>
        /^(ul|ol|p|div|h[1-6])$/.test(c.tagName.toLowerCase()),
      );
      if (hasBlocks) {
        el.childNodes.forEach(block);
        flush();
      } else {
        const runs: Run[] = [];
        el.childNodes.forEach((c) => inline(c, {}, runs));
        push("p", runs);
      }
    } else {
      inline(el, {}, loose);
    }
  };

  doc.body.childNodes.forEach(block);
  flush();
  return blocks;
}

export function plainTextToBlocks(text: string | null | undefined): Block[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const bullet = /^[-*•]\s*/.exec(line);
      return bullet
        ? { kind: "bullet" as const, runs: [{ text: line.slice(bullet[0].length) }], level: 0 }
        : { kind: "p" as const, runs: [{ text: line }] };
    });
}
