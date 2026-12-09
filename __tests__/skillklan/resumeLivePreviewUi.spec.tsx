// Requirement — owner 2026-12-09 («Так, R2»), plan §6: on a desktop screen
// (≥ 1024 px) the resume page shows the resume as a PDF beside the sections, in
// the chosen template, behind «Шаблони резюме» (D171):
//   · switch on, wide screen: the preview is there and is drawn from this
//     resume; switch off, or a narrow screen (the phone flow is R5): no preview,
//     and no PDF is drawn at all;
//   · the template picked beside the preview is the one the PDF export uses
//     (one look per resume, not two that drift apart).
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON } from "@/skillklan/features";
import { SectionType, type Resume } from "@/models/profile.model";

const { generateResumePdfBlob, saveResumeExportSettings } = vi.hoisted(() => ({
  generateResumePdfBlob: vi.fn(async () => ({ blob: new Blob(["%PDF"]), filename: "r.pdf" })),
  saveResumeExportSettings: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/components/profile/resume-pdf", () => ({ generateResumePdfBlob }));
vi.mock("@/actions/profile/resumeLook", () => ({ saveResumeExportSettings }));
// pdf.js does not run in jsdom; the pane's own drawing is tested elsewhere.
vi.mock("@/components/pdf-export/PdfPreviewPane", () => ({
  PdfPreviewPane: ({ previewLabel }: { previewLabel: string }) => <div>{previewLabel} pane</div>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/dashboard/profile",
}));
vi.mock("@/actions/profile.actions", () => ({
  deleteResumeById: vi.fn(),
  setDefaultResume: vi.fn(),
  deleteCertification: vi.fn(),
  deleteSkillsSection: vi.fn(),
}));
vi.mock("@/actions/profile/resumeExtras", () => ({ deleteResumeEntry: vi.fn() }));
vi.mock("@/actions/userSettings.actions", () => ({ getUserSettings: vi.fn(async () => ({ success: false })) }));
vi.mock("@/actions/resumeImport.actions", () => ({ resolveImportCard: vi.fn() }));
vi.mock("@/utils/ai.utils", () => ({ checkOllamaConnection: vi.fn(async () => ({ isConnected: false })) }));
vi.mock("@/components/agent/AgentChatProvider", () => ({
  useAgentChat: () => ({ open: vi.fn(), sendMessage: vi.fn(), clear: vi.fn(async () => {}), approvalPending: false }),
}));
vi.mock("@/components/profile/AddResumeSection", () => ({ default: () => null }));
// What the export dialog is handed is the look it exports with.
const exported: { template?: string } = {};
vi.mock("@/components/profile/ExportPdfDialog", () => ({
  ExportPdfDialog: ({ look }: { look?: { settings: { template: string } } }) => {
    exported.template = look?.settings.template;
    return null;
  },
}));

import ResumeContainer from "@/components/profile/ResumeContainer";

let wide = true;
beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
});
beforeEach(() => {
  generateResumePdfBlob.mockClear();
  exported.template = undefined;
  localStorage.clear();
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(min-width: 1024px)" && wide,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as any;
});

const resume: Resume = {
  id: "r1",
  title: "QA",
  ContactInfo: { id: "c", resumeId: "r1", firstName: "Olena", lastName: "Koval", headline: "QA", email: "o@example.com", phone: "1" } as any,
  ResumeSections: [{ id: "s", resumeId: "r1", sectionTitle: "Summary", sectionType: SectionType.SUMMARY, summary: { id: "x", content: "<p>Hi</p>" } } as any],
};

const renderPage = (on: boolean) =>
  render(
    <FeaturesProvider value={{ ...ALL_FEATURES_ON, resumeTemplates: on }}>
      <ResumeContainer resume={resume} defaultResumeId={null} />
    </FeaturesProvider>,
  );

it("switch on, wide screen: the preview is beside the sections, drawn from this resume", async () => {
  wide = true;
  renderPage(true);
  expect(await screen.findByRole("complementary", { name: "Live preview" })).toBeInTheDocument();
  await vi.waitFor(() => expect(generateResumePdfBlob).toHaveBeenCalled());
  expect((generateResumePdfBlob.mock.calls[0] as unknown[])[0]).toMatchObject({ id: "r1" });
});

it.each([
  ["switch off", false, true],
  ["narrow screen", true, false],
])("%s: no preview and no PDF drawn", async (_, on, isWide) => {
  wide = isWide;
  renderPage(on);
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByRole("complementary", { name: "Live preview" })).toBeNull();
  expect(generateResumePdfBlob).not.toHaveBeenCalled();
});

it("the template picked beside the preview is the one the export uses", async () => {
  wide = true;
  renderPage(true);
  const select = await screen.findByRole("combobox", { name: "Template" });
  await userEvent.click(select);
  await userEvent.click(await screen.findByRole("option", { name: "Professional" }));
  expect(exported.template).toBe("professional");
});
