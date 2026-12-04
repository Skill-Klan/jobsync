import { notFound } from "next/navigation";
import type { Metadata } from "next";
import DocumentEditor from "@/components/documents/DocumentEditor";
import BpmnEditor from "@/components/documents/BpmnEditor";
import { canDeleteDocument, myStudents } from "@/skillklan/documents/access";
import { openDocument } from "@/skillklan/documents/session";
import { getTranslations } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("documents") };
}

// One shared document (D119–D126): only its student and an attached mentor who
// still has that student (the backend's answer, asked now). Anyone else, a
// switched-off part, an unknown id — not found, the same for all.
async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const opened = await openDocument(id, { fresh: true });
  if (!opened.ok) notFound();
  let studentName: string | null = null;
  if (opened.role === "mentor") {
    const students = await myStudents(opened.viewer.cabinetId);
    studentName = students?.find((s) => s.userId === opened.studentCabinetId)?.name || null;
  }
  // A BPMN schema (D154) — its own editor with the pencil (D122).
  const Editor = opened.kind === "bpmn" ? BpmnEditor : DocumentEditor;
  // «Видалити» — only for whoever may (D160, D162).
  const canDelete = await canDeleteDocument(id, opened.viewer.cabinetId);
  return (
    <div className="col-span-3">
      <Editor
        id={id}
        title={opened.title}
        userName={opened.viewer.name}
        studentName={studentName}
        role={opened.role}
        canDelete={canDelete}
      />
    </div>
  );
}

export default DocumentPage;
