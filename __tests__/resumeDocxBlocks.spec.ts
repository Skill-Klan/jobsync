import { describe, expect, it } from "vitest";
import {
  htmlToBlocks,
  plainTextToBlocks,
  type Block,
} from "@/components/profile/resume-docx/htmlToBlocks";

// The rich-text descriptions (TipTap HTML) and the plain-text ones (R1
// sections) as the blocks the Word file is made of. What a block must be comes
// from what the PDF prints for the same HTML (html-to-pdf): "1." for an
// ordered list, "•" for a bullet, a nested list under its item, no empty lines.

const shape = (blocks: Block[]) =>
  blocks.map((b) => ({
    kind: b.kind,
    level: b.level ?? 0,
    text: b.runs.map((r) => (r.br ? "\n" : r.text)).join(""),
  }));

describe("htmlToBlocks", () => {
  it("keeps an ordered list numbered, not bulleted", () => {
    const blocks = htmlToBlocks("<ol><li>First</li><li>Second</li></ol>");
    expect(shape(blocks)).toEqual([
      { kind: "number", level: 0, text: "First" },
      { kind: "number", level: 0, text: "Second" },
    ]);
    expect(blocks[0].list).toBe(blocks[1].list);
  });

  it("starts every ordered list from 1: two lists are two lists", () => {
    const blocks = htmlToBlocks("<ol><li>A</li></ol><p>Between</p><ol><li>B</li></ol>");
    const [a, , b] = blocks;
    expect(a.kind).toBe("number");
    expect(b.kind).toBe("number");
    expect(a.list).not.toBe(b.list);
  });

  it("keeps a bullet list bulleted", () => {
    expect(shape(htmlToBlocks("<ul><li>One</li><li>Two</li></ul>"))).toEqual([
      { kind: "bullet", level: 0, text: "One" },
      { kind: "bullet", level: 0, text: "Two" },
    ]);
  });

  it("keeps the depth of nested lists, and their kind at each depth", () => {
    const html =
      "<ul><li><p>Top</p><ul><li><p>Inner</p><ol><li><p>Deep</p></li></ol></li></ul></li><li><p>Next</p></li></ul>";
    expect(shape(htmlToBlocks(html))).toEqual([
      { kind: "bullet", level: 0, text: "Top" },
      { kind: "bullet", level: 1, text: "Inner" },
      { kind: "number", level: 2, text: "Deep" },
      { kind: "bullet", level: 0, text: "Next" },
    ]);
  });

  it("drops empty paragraphs, as the editor leaves them", () => {
    expect(shape(htmlToBlocks("<p></p><p>Text</p><p> </p><p><br></p>"))).toEqual([
      { kind: "p", level: 0, text: "Text" },
    ]);
  });

  it("keeps a line break inside a paragraph, and none at its edges", () => {
    const [p] = htmlToBlocks("<p><br>One<br>Two<br></p>");
    expect(p.runs).toEqual([{ text: "One" }, { text: "", br: true }, { text: "Two" }]);
  });

  it("reads a non-breaking space as a space", () => {
    expect(shape(htmlToBlocks("<p>10&nbsp;000 users</p>"))[0].text).toBe("10 000 users");
  });

  it("keeps bold and italic, and a heading as a sub-heading", () => {
    const blocks = htmlToBlocks("<h2>Role</h2><p><strong>Bold</strong> and <em>it</em></p>");
    expect(blocks[0]).toMatchObject({ kind: "h2", runs: [{ text: "Role", bold: true }] });
    expect(blocks[1].runs).toEqual([
      { text: "Bold", bold: true },
      { text: " and " },
      { text: "it", italic: true },
    ]);
  });

  it("keeps the characters & < > as text", () => {
    expect(shape(htmlToBlocks("<p>R&amp;D &lt;QA&gt; 5 &gt; 3</p>"))[0].text).toBe("R&D <QA> 5 > 3");
  });

  it("gives nothing for nothing", () => {
    expect(htmlToBlocks("")).toEqual([]);
    expect(htmlToBlocks(null)).toEqual([]);
    expect(htmlToBlocks("   ")).toEqual([]);
  });
});

describe("plainTextToBlocks", () => {
  it("reads a line starting with -, * or • as a bullet, like the PDF", () => {
    expect(shape(plainTextToBlocks("Intro\n- one\n* two\n•three\n  - four  \n\nOutro"))).toEqual([
      { kind: "p", level: 0, text: "Intro" },
      { kind: "bullet", level: 0, text: "one" },
      { kind: "bullet", level: 0, text: "two" },
      { kind: "bullet", level: 0, text: "three" },
      { kind: "bullet", level: 0, text: "four" },
      { kind: "p", level: 0, text: "Outro" },
    ]);
  });

  it("keeps a hyphen inside a line", () => {
    expect(shape(plainTextToBlocks("Front-end – React"))).toEqual([
      { kind: "p", level: 0, text: "Front-end – React" },
    ]);
  });
});
