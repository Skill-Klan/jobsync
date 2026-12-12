// Requirement — resume builder R5, owner 2026-12-09 (D173): «R5: обираю
// варіант А — вкладки Форма і Перегляд внизу». On a screen too narrow for the
// preview beside the sections (below 1024 px):
//   - the resume page keeps its sections, with tabs "Form" and "Preview" below;
//   - it opens on "Form", and no PDF is drawn until "Preview" is chosen —
//     react-pdf is heavy for a phone;
//   - "Preview" shows the resume as a PDF in its template, with the template
//     choice, in place of the sections; "Form" brings the sections back as
//     they were (an entry open for editing is not lost);
//   - a wide screen keeps the preview beside the sections and has no tabs;
//   - nothing of this while «Шаблони резюме» is off.
import en from "@/i18n/messages/en/profile.json";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Resume } from "@/models/profile.model";

vi.mock("@/components/agent/AgentChatProvider", () => ({
  useAgentChat: () => ({ open: vi.fn(), sendMessage: vi.fn(), clear: vi.fn(), approvalPending: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/actions/profile.actions", () => ({
  deleteResumeById: vi.fn(),
  deleteCertification: vi.fn(),
  deleteSkillsSection: vi.fn(),
  setDefaultResume: vi.fn(),
}));
vi.mock("@/actions/resumeImport.actions", () => ({ resolveImportCard: vi.fn() }));
vi.mock("@/actions/userSettings.actions", () => ({
  getUserSettings: vi.fn(async () => ({ success: false })),
}));
vi.mock("@/utils/ai.utils", () => ({
  checkOllamaConnection: vi.fn(async () => ({ isConnected: false })),
}));
vi.mock("@/components/profile/AddResumeSection", () => ({ default: () => null }));
vi.mock("@/actions/profile/resumeLook", () => ({
  saveResumeExportSettings: vi.fn(async () => ({ success: true })),
}));
const generate = vi.fn(async (resume: Resume) => ({
  blob: new Blob([resume.title]),
  filename: "resume.pdf",
}));
vi.mock("@/components/profile/resume-pdf", () => ({
  generateResumePdfBlob: (resume: Resume) => generate(resume),
}));
vi.mock("@/components/pdf-export/PdfPreviewPane", () => ({
  PdfPreviewPane: ({ blob }: { blob: Blob | null }) => (
    <div data-testid="pdf">{blob ? "drawn" : "empty"}</div>
  ),
}));

import ResumeContainer from "@/components/profile/ResumeContainer";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON } from "@/skillklan/features";

function screenWidth(wide: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: wide,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

const resume = {
  id: "r1",
  title: "QA resume",
  ContactInfo: {
    id: "c1",
    resumeId: "r1",
    firstName: "Test",
    lastName: "Person",
    headline: "Junior QA",
    email: "test.person@example.com",
  },
  ResumeSections: [],
} as unknown as Resume;

const tab = (name: RegExp) => screen.getByRole("tab", { name });
// The Form | Preview switch; the resume's language tabs (R7) are another tablist.
const VIEW_TABS = { name: en.resumeEditor.tabs };
const sections = () => screen.getByText("Junior QA");

describe("resume page on a phone (R5, D173)", () => {
  beforeEach(() => {
    generate.mockClear();
    screenWidth(false);
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });

  it("opens on the form, with Form and Preview tabs, drawing no PDF", async () => {
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    expect(screen.getByRole("tablist", VIEW_TABS)).toBeInTheDocument();
    expect(tab(/^form$/i)).toHaveAttribute("aria-selected", "true");
    expect(tab(/^preview$/i)).toHaveAttribute("aria-selected", "false");
    expect(sections()).toBeVisible();
    expect(screen.queryByTestId("pdf")).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(generate).not.toHaveBeenCalled();
  });

  it("Preview shows the resume as a PDF with the template choice, in place of the sections", async () => {
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    await userEvent.click(tab(/^preview$/i));
    expect(tab(/^preview$/i)).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(screen.getByTestId("pdf")).toHaveTextContent("drawn"));
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }));
    expect(screen.getByRole("combobox", { name: /template/i })).toBeInTheDocument();
    expect(sections()).not.toBeVisible();
  });

  it("Form brings the sections back — the same ones, kept while hidden", async () => {
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    // Kept, not rebuilt: an entry open for editing keeps its text and its
    // pending save while the person looks at the PDF.
    const before = sections();
    await userEvent.click(tab(/^preview$/i));
    await userEvent.click(tab(/^form$/i));
    expect(sections()).toBe(before);
    expect(sections()).toBeVisible();
    expect(screen.queryByTestId("pdf")).toBeNull();
  });

  it("opens the preview at its top, and brings the form back where it was left", async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    Object.defineProperty(window, "scrollY", { value: 640, configurable: true });
    await userEvent.click(tab(/^preview$/i));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    await userEvent.click(tab(/^form$/i));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 640 });
  });

  it("a wide screen keeps the preview beside the sections, without tabs", async () => {
    screenWidth(true);
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    expect(screen.queryByRole("tablist", VIEW_TABS)).toBeNull();
    expect(sections()).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("pdf")).toHaveTextContent("drawn"));
  });

  it("paired: no tabs while «Шаблони резюме» is off", () => {
    render(
      <FeaturesProvider value={{ ...ALL_FEATURES_ON, resumeTemplates: false }}>
        <ResumeContainer resume={resume} defaultResumeId={null} />
      </FeaturesProvider>,
    );
    expect(screen.queryByRole("tablist", VIEW_TABS)).toBeNull();
    expect(sections()).toBeVisible();
  });
});
