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
const { generateResumeDocxBlob, triggerDownload, toastError, toastSuccess, toastLoading, preview } = vi.hoisted(() => ({
  generateResumeDocxBlob: vi.fn(),
  triggerDownload: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastLoading: vi.fn(() => "toast-1"),
  preview: { isGenerating: false },
}));
vi.mock("@/components/profile/resume-container/useResumePdfPreview", () => ({
  useResumePdfPreview: () => ({
    blob: new Blob(["%PDF"]),
    filename: "Sample resume - Harvard.pdf",
    isGenerating: preview.isGenerating,
    error: null,
  }),
}));
vi.mock("@/components/profile/resume-docx", () => ({ generateResumeDocxBlob }));
vi.mock("@/components/pdf-export/download", async (orig) => ({
  ...(await orig<typeof import("@/components/pdf-export/download")>()),
  triggerDownload,
}));
vi.mock("@/lib/toast", () => ({ toastError, toastSuccess, toastLoading }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { ExportPdfDialog } from "@/components/profile/ExportPdfDialog";
import { useResumeDocxExport } from "@/components/profile/resume-container/useResumeDocxExport";

const settings = RESUME_TEMPLATE_DEFAULTS.harvard;
function renderDialog(withWord: boolean, own = settings) {
  const look = { settings: own, setSettings: vi.fn(), ready: true, reset: vi.fn() };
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
  preview.isGenerating = false;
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
    await user.click(screen.getByRole("button", { name: "Download Word" }));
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

  // Retro review of R6: every template is one column already, and Word is not
  // what the preview shows — the texts say what the Word file is instead.
  it("on Word, says what the Word file is: the preview is the PDF, the text editable", async () => {
    const user = userEvent.setup();
    renderDialog(true);
    await user.click(screen.getByRole("radio", { name: "Word" }));
    expect(screen.getByText("Adjust the look and download the resume as a Word file.")).toBeInTheDocument();
    expect(screen.queryByText(/preview the file before exporting/i)).not.toBeInTheDocument();
    // Word draws a few rules its own way: "almost", not a promise of the same.
    expect(screen.getByText(/The preview shows the PDF\. The Word file will look almost the same, and you can edit its text\./)).toBeInTheDocument();
    expect(screen.queryByText(/one column/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download Word" })).toBeInTheDocument();
    // Harvard is set in Tinos, which Times New Roman matches: no font warning.
    expect(screen.queryByText(/Arial/)).not.toBeInTheDocument();
  });

  it("warns that Word sets Inter in Arial, only when the font is Inter", async () => {
    const user = userEvent.setup();
    renderDialog(true, { ...settings, font: "helvetica" });
    expect(screen.queryByText(/Arial/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Word" }));
    expect(screen.getByText(/Arial/)).toHaveTextContent(/Inter/);
  });

  it("Word does not wait for the PDF preview; the PDF does", async () => {
    preview.isGenerating = true;
    const user = userEvent.setup();
    const { onExportDocx } = renderDialog(true);
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Word" }));
    const word = screen.getByRole("button", { name: "Download Word" });
    expect(word).toBeEnabled();
    await user.click(word);
    expect(onExportDocx).toHaveBeenCalledWith(settings);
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

  it("says so when the file cannot be made, and logs why", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // A library's message can quote the text it choked on — the resume's.
    generateResumeDocxBlob.mockRejectedValue(new TypeError("bad run: Alex Sample, QA Engineer"));
    const { result } = renderHook(() => useResumeDocxExport(SAMPLE_RESUME));
    await act(() => result.current.handleExportDocx(settings));
    expect(triggerDownload).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
    // The failure replaces the "preparing" toast rather than stacking under it.
    expect(toastError.mock.calls[0][2]).toEqual({ id: "toast-1" });
    expect(log).toHaveBeenCalled();
    const logged = log.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("TypeError");
    // Nothing of the person's resume goes to the console.
    expect(logged).not.toContain("Alex");
    log.mockRestore();
  });

  // Retro review of R6: the dialog closes at once and the Word library loads
  // first — on a slow phone, seconds of nothing without a sign.
  it("shows that the Word file is being prepared until it is downloaded", async () => {
    let finish: (v: { blob: Blob; filename: string }) => void = () => {};
    generateResumeDocxBlob.mockReturnValue(new Promise((r) => (finish = r)));
    const { result } = renderHook(() => useResumeDocxExport(SAMPLE_RESUME));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.handleExportDocx(settings);
    });
    await vi.waitFor(() => expect(toastLoading).toHaveBeenCalledWith("Preparing the Word file…"));
    expect(toastSuccess).not.toHaveBeenCalled();
    await act(async () => {
      finish({ blob: new Blob(["docx"]), filename: "x.docx" });
      await done;
    });
    expect(triggerDownload).toHaveBeenCalled();
    expect(toastSuccess.mock.calls[0][2]).toEqual({ id: "toast-1" });
  });
});
