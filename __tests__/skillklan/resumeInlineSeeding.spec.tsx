// Requirement — resume builder R2b (owner «Так, R2», 2026-12-09): an entry
// edited in the page opens with what the student already wrote. The rich-text
// editor (Tiptap) takes its text once, when it is created, and ignores later
// values — the stand-in below does the same, so a form that loads the entry
// after the editor is made shows an empty editor, as it did in a local check.
import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { SectionType, type ResumeSection } from "@/models/profile.model";

vi.mock("@/actions/profile.actions", () => ({
  addResumeSummary: vi.fn(),
  updateResumeSummary: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/lib/toast", () => ({ toastSuccess: vi.fn(), toastError: vi.fn() }));
vi.mock("@/components/TiptapEditor", () => ({
  default: function TiptapEditor({ field }: { field: { value?: string } }) {
    const [initial] = useState(field.value ?? "");
    return <textarea data-testid="tiptap-editor" readOnly value={initial} />;
  },
}));

import AddResumeSummary from "@/components/profile/AddResumeSummary";

const summary: ResumeSection = {
  id: "s1",
  resumeId: "r1",
  sectionTitle: "Summary",
  sectionType: SectionType.SUMMARY,
  summary: { content: "<p>Junior QA engineer</p>" },
};

it.each([true, false])("inline=%s: the summary opens with its text", async (inline) => {
  render(
    <AddResumeSummary
      inline={inline}
      resumeId="r1"
      dialogOpen
      setDialogOpen={vi.fn()}
      summaryToEdit={summary}
    />,
  );
  expect(await screen.findByTestId("tiptap-editor")).toHaveValue("<p>Junior QA engineer</p>");
  expect(screen.getByDisplayValue("Summary")).toBeInTheDocument();
});
