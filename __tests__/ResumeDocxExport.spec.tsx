import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resume } from "@/models/profile.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";

// R6 (D174): in the export dialog the person picks PDF or Word; Word comes in
// the look the dialog shows, and only while «Шаблони резюме» is on.

vi.mock("@/components/pdf-export/PdfPreviewPane", () => ({
  PdfPreviewPane: () => <div data-testid="pdf-preview" />,
}));
vi.mock("@/components/profile/resume-container/useResumePdfPreview", () => ({
  useResumePdfPreview: () => ({
    blob: new Blob(["%PDF"]),
    filename: "Sample resume - Harvard.pdf",
    isGenerating: false,
    error: null,
  }),
}));

const { generateResumeDocxBlob, triggerDownload, toastError, toastSuccess } = vi.hoisted(() => ({
  generateResumeDocxBlob: vi.fn(),
  triggerDownload: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock("@/components/profile/resume-docx", () => ({ generateResumeDocxBlob }));
vi.mock("@/components/pdf-export/download", async (orig) => ({
  ...(await orig<typeof import("@/components/pdf-export/download")>()),
  triggerDownload,
}));
vi.mock("@/lib/toast", () => ({ toastError, toastSuccess }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { ExportPdfDialog } from "@/components/profile/ExportPdfDialog";
import { useResumeDocxExport } from "@/components/profile/resume-container/useResumeDocxExport";

const settings = RESUME_TEMPLATE_DEFAULTS.harvard;
const look = { settings, setSettings: vi.fn(), ready: true, reset: vi.fn() };

function renderDialog(withWord: boolean) {
  const onExport = vi.fn();
  const onExportDocx = vi.fn();
  render(
    <ExportPdfDialog
      open
      onOpenChange={vi.fn()}
      resume={SAMPLE_RESUME}
      onExport={onExport}
      onExportDocx={withWord ? onExportDocx : undefined}
      look={look}
    />,
  );
  return { onExport, onExportDocx };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("export dialog: PDF or Word (R6)", () => {
  it("offers PDF and Word, PDF first", () => {
    renderDialog(true);
    const group = screen.getByRole("radiogroup", { name: "File format" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "PDF" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Word" })).toHaveAttribute("aria-checked", "false");
  });

  it("exports Word in the dialog's look, not a PDF", async () => {
    const user = userEvent.setup();
    const { onExport, onExportDocx } = renderDialog(true);
    await user.click(screen.getByRole("radio", { name: "Word" }));
    expect(screen.getByRole("radio", { name: "Word" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("heading", { name: "Export to Word" })).toBeInTheDocument();
    expect(screen.getByText(/same template in one column/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Export" }));
    expect(onExportDocx).toHaveBeenCalledWith(settings);
    expect(onExport).not.toHaveBeenCalled();
  });

  it("back on PDF exports the PDF as before", async () => {
    const user = userEvent.setup();
    const { onExport, onExportDocx } = renderDialog(true);
    await user.click(screen.getByRole("radio", { name: "Word" }));
    await user.click(screen.getByRole("radio", { name: "PDF" }));
    await user.click(screen.getByRole("button", { name: "Export" }));
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(onExport.mock.calls[0][0]).toEqual(settings);
    expect(onExportDocx).not.toHaveBeenCalled();
  });

  it("without Word (the switch off) there is no choice", () => {
    renderDialog(false);
    expect(screen.queryByRole("radiogroup", { name: "File format" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Export to PDF" })).toBeInTheDocument();
  });
});

describe("downloading the Word file (R6)", () => {
  it("downloads the .docx and attaches nothing", async () => {
    const blob = new Blob(["docx"]);
    generateResumeDocxBlob.mockResolvedValue({ blob, filename: "Sample resume - Harvard.docx" });
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { result } = renderHook(() => useResumeDocxExport(SAMPLE_RESUME));
    await act(() => result.current.handleExportDocx(settings));
    expect(generateResumeDocxBlob).toHaveBeenCalledWith(SAMPLE_RESUME, settings);
    expect(triggerDownload).toHaveBeenCalledWith(blob, "Sample resume - Harvard.docx");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("an empty resume makes no file", async () => {
    const empty = { id: "e", title: "Empty", ResumeSections: [] } as unknown as Resume;
    const { result } = renderHook(() => useResumeDocxExport(empty));
    await act(() => result.current.handleExportDocx(settings));
    expect(generateResumeDocxBlob).not.toHaveBeenCalled();
    expect(triggerDownload).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it("says so when the file cannot be made", async () => {
    generateResumeDocxBlob.mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useResumeDocxExport(SAMPLE_RESUME));
    await act(() => result.current.handleExportDocx(settings));
    expect(triggerDownload).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });
});
