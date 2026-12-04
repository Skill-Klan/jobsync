"use client";
import { useEffect, useState } from "react";
import type { Editor, Extensions } from "@tiptap/core";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import { Table as TableIcon } from "lucide-react";
import { Toggle } from "@/components/ui/toggle";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n/client";

// Tables in a shared document (owner 2026-12-04, D152–D153; the documents'
// requirements §4.3): «Таблиця» puts a 3 × 3 table with a header row at the cursor;
// inside a table — its actions (rows, columns, merge or split, delete). Columns are
// not resized by dragging: widths would be one more thing two people edit at once.

export const TABLE_EXTENSIONS: Extensions = [Table.configure({ resizable: false }), TableRow, TableHeader, TableCell];

type ActionKey =
  | "addRowBefore"
  | "addRowAfter"
  | "deleteRow"
  | "addColumnBefore"
  | "addColumnAfter"
  | "deleteColumn"
  | "mergeOrSplit"
  | "deleteTable";

type Action = { key: ActionKey; run: (e: Editor) => boolean; danger?: boolean };

const ACTIONS: Action[] = [
  { key: "addRowBefore", run: (e) => e.chain().focus().addRowBefore().run() },
  { key: "addRowAfter", run: (e) => e.chain().focus().addRowAfter().run() },
  { key: "deleteRow", run: (e) => e.chain().focus().deleteRow().run() },
  { key: "addColumnBefore", run: (e) => e.chain().focus().addColumnBefore().run() },
  { key: "addColumnAfter", run: (e) => e.chain().focus().addColumnAfter().run() },
  { key: "deleteColumn", run: (e) => e.chain().focus().deleteColumn().run() },
  { key: "mergeOrSplit", run: (e) => e.chain().focus().mergeOrSplit().run() },
  { key: "deleteTable", run: (e) => e.chain().focus().deleteTable().run(), danger: true },
];

export default function TableTools({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const t = useTranslations("documents");
  // Follows the cursor: the actions show only inside a table.
  const [, setTick] = useState(0);
  useEffect(() => {
    const rerender = () => setTick((n) => n + 1);
    editor.on("transaction", rerender);
    return () => {
      editor.off("transaction", rerender);
    };
  }, [editor]);
  const inTable = editor.isActive("table");

  return (
    <>
      <Toggle
        size="sm"
        disabled={disabled}
        pressed={inTable}
        onPressedChange={() => {
          if (!inTable) editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        }}
        aria-label={t("editor.toolbar.table")}
        title={t("editor.toolbar.table")}
      >
        <TableIcon className="h-4 w-4" aria-hidden />
      </Toggle>
      {inTable && !disabled && (
        <div role="group" aria-label={t("editor.table.label")} className="flex basis-full flex-wrap gap-1 border-t pt-1">
          {ACTIONS.map(({ key, run, danger }) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant="ghost"
              className={danger ? "h-7 px-2 text-destructive hover:text-destructive" : "h-7 px-2"}
              onClick={() => run(editor)}
            >
              {t(`editor.table.${key}`)}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
