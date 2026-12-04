// Requirement — owner 2026-12-04, D152 «Таблиці, далі BPMN» (tables first), D153 (the
// four TipTap table packages); the shared documents' requirements
// (jobsync-спільні-документи §4.3): a table in a text document — add and delete a
// row and a column; the option the owner picked said «додають рядки й стовпці,
// обʼєднують клітинки»; a table pasted from Word / Google Docs keeps its structure.
//   · «Таблиця» in the toolbar puts a 3 × 3 table with a header row where the
//     cursor is;
//   · inside a table — the table's actions: a row above / below, delete the row,
//     a column left / right, delete the column, merge or split the selected cells,
//     delete the table; outside a table — none of them;
//   · the editor not editable yet (not synced) — «Таблиця» does nothing;
//   · a table that comes in as HTML stays a table (rows, cells, header);
//   · D146 still holds inside a table: a comment on a cell is not a change of the
//     work, a word in a cell is.
// The real editor (TipTap in jsdom), not a mock: the counts are read from the
// document itself.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor, getSchema, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { prosemirrorJSONToYDoc } from "y-prosemirror";
import * as Y from "yjs";
import { setTestLocale } from "../helpers/i18n";

vi.mock("server-only", () => ({}));

import TableTools, { TABLE_EXTENSIONS } from "@/components/documents/tables";
import { CommentMark } from "@/components/documents/commentMark";
import { workKey } from "@/skillklan/documents/workKey";

let editor: Editor;
const make = (content: string) => {
  editor = new Editor({ extensions: [StarterKit, ...TABLE_EXTENSIONS], content });
  return editor;
};

// The first table of the document: its rows, each as the list of its cells' kinds.
function tableOf(json: JSONContent): JSONContent | undefined {
  return json.content?.find((n) => n.type === "table");
}
const shape = () =>
  (tableOf(editor.getJSON())?.content ?? []).map((row) =>
    (row.content ?? []).map((cell) => (cell.type === "tableHeader" ? "th" : "td") + ((cell.attrs?.colspan ?? 1) > 1 ? `×${cell.attrs!.colspan}` : "")),
  );
const actions = () => screen.queryByRole("group", { name: "Дії з таблицею" });
const press = (name: string) => userEvent.click(within(actions()!).getByRole("button", { name }));

beforeEach(() => setTestLocale("uk"));
afterEach(() => editor?.destroy());

describe("D152 — a table in a document", () => {
  it("«Таблиця» puts a 3 × 3 table with a header row at the cursor, and its actions appear", async () => {
    make("<p>Вступ</p>");
    render(<TableTools editor={editor} disabled={false} />);
    expect(actions()).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Таблиця" }));
    expect(shape()).toEqual([
      ["th", "th", "th"],
      ["td", "td", "td"],
      ["td", "td", "td"],
    ]);
    expect(editor.isActive("table")).toBe(true);
    expect(actions()).toBeInTheDocument();
    expect(editor.getText()).toContain("Вступ");
  });

  it("outside a table there are no table actions (paired: inside — there are)", async () => {
    make("<p>Вступ</p><table><tr><th>A</th></tr><tr><td>1</td></tr></table>");
    render(<TableTools editor={editor} disabled={false} />);
    editor.commands.setTextSelection(2);
    expect(editor.isActive("table")).toBe(false);
    expect(actions()).not.toBeInTheDocument();
    editor.commands.focus("end");
    expect(await screen.findByRole("group", { name: "Дії з таблицею" })).toBeInTheDocument();
  });

  it("rows: below, above, delete — each changes the count by one", async () => {
    make("<p>Вступ</p>");
    render(<TableTools editor={editor} disabled={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Таблиця" }));
    await press("Рядок нижче");
    expect(shape()).toHaveLength(4);
    await press("Рядок вище");
    expect(shape()).toHaveLength(5);
    await press("Видалити рядок");
    expect(shape()).toHaveLength(4);
  });

  it("columns: right, left, delete — each changes the count by one in every row", async () => {
    make("<p>Вступ</p>");
    render(<TableTools editor={editor} disabled={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Таблиця" }));
    await press("Стовпець праворуч");
    expect(shape().map((r) => r.length)).toEqual([4, 4, 4]);
    await press("Стовпець ліворуч");
    expect(shape().map((r) => r.length)).toEqual([5, 5, 5]);
    await press("Видалити стовпець");
    expect(shape().map((r) => r.length)).toEqual([4, 4, 4]);
  });

  it("merging two selected cells makes one cell over two columns; pressing again splits it back", async () => {
    make("<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>");
    render(<TableTools editor={editor} disabled={false} />);
    // the two cells of the second row
    const cells: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell") cells.push(pos);
    });
    editor.commands.setCellSelection({ anchorCell: cells[0], headCell: cells[1] });
    expect(await screen.findByRole("group", { name: "Дії з таблицею" })).toBeInTheDocument();
    await press("Обʼєднати або розділити клітинки");
    expect(shape()).toEqual([["th", "th"], ["td×2"]]);
    await press("Обʼєднати або розділити клітинки");
    expect(shape()).toEqual([
      ["th", "th"],
      ["td", "td"],
    ]);
  });

  it("«Видалити таблицю» removes the table and keeps the rest of the text", async () => {
    make("<p>Вступ</p>");
    render(<TableTools editor={editor} disabled={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Таблиця" }));
    await press("Видалити таблицю");
    expect(tableOf(editor.getJSON())).toBeUndefined();
    expect(editor.getText()).toContain("Вступ");
    expect(actions()).not.toBeInTheDocument();
  });

  it("not editable yet — «Таблиця» is off and puts nothing (paired: editable — it does, above)", async () => {
    make("<p>Вступ</p>");
    render(<TableTools editor={editor} disabled />);
    const button = screen.getByRole("button", { name: "Таблиця" });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(tableOf(editor.getJSON())).toBeUndefined();
  });

  it("a table that comes in as HTML (Word, Google Docs) stays a table with its header", () => {
    make("<table><tr><th>Вимога</th><th>Пріоритет</th></tr><tr><td>Вхід</td><td>Високий</td></tr></table>");
    expect(shape()).toEqual([
      ["th", "th"],
      ["td", "td"],
    ]);
    expect(editor.getText()).toContain("Пріоритет");
  });
});

describe("D146 inside a table — what counts as a change of the work", () => {
  const schema = getSchema([StarterKit, ...TABLE_EXTENSIONS, CommentMark]);
  const cell = (text: string, marks?: JSONContent["marks"]): JSONContent => ({
    type: "tableCell",
    content: [{ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] }],
  });
  const docWith = (second: JSONContent): Uint8Array => {
    const json: JSONContent = {
      type: "doc",
      content: [{ type: "table", content: [{ type: "tableRow", content: [cell("Вхід"), second] }] }],
    };
    return Y.encodeStateAsUpdate(prosemirrorJSONToYDoc(schema, json, "default"));
  };

  it("a comment on a cell's text is not a change; another word in the cell is", () => {
    const base = workKey(docWith(cell("Високий")));
    expect(workKey(docWith(cell("Високий", [{ type: "comment", attrs: { id: "c1" } }])))).toBe(base);
    expect(workKey(docWith(cell("Низький")))).not.toBe(base);
  });
});
