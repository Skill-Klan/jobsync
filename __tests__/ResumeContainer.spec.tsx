import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Resume } from "@/models/profile.model";

const chat = {
  open: vi.fn(),
  sendMessage: vi.fn(),
  clear: vi.fn(async () => {}),
  approvalPending: false,
};
vi.mock("@/components/agent/AgentChatProvider", () => ({
  useAgentChat: () => chat,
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
vi.mock("@/actions/resumeImport.actions", () => ({
  resolveImportCard: vi.fn(),
}));
vi.mock("@/actions/userSettings.actions", () => ({
  getUserSettings: vi.fn(async () => ({ success: false })),
}));
vi.mock("@/utils/ai.utils", () => ({
  checkOllamaConnection: vi.fn(async () => ({ isConnected: false })),
}));

// Unrelated to the Review button — stub out so its own heavy dialogs and
// dependencies don't have to be satisfied for this test.
vi.mock("@/components/profile/AddResumeSection", () => ({
  default: () => null,
}));

const saveLook = vi.fn(async (..._args: unknown[]) => ({ success: true }));
vi.mock("@/actions/profile/resumeLook", () => ({
  saveResumeExportSettings: (...args: unknown[]) => saveLook(...args),
}));
vi.mock("@/components/profile/resume-pdf", () => ({
  generateResumePdfBlob: async () => ({ blob: new Blob(["x"]), filename: "x.pdf" }),
}));
vi.mock("@/components/pdf-export/PdfPreviewPane", () => ({
  PdfPreviewPane: () => <div data-testid="pane" />,
}));

import ResumeContainer from "@/components/profile/ResumeContainer";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON } from "@/skillklan/features";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";
import { waitFor, within } from "@testing-library/react";

const resume: Resume = { id: "r1", title: "Senior Engineer Resume" };

const clickReview = () =>
  userEvent.click(screen.getByRole("button", { name: /^review$/i }));

describe("ResumeContainer — Review button", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    chat.approvalPending = false;
    chat.clear.mockImplementation(async () => {});
  });

  it("opens the panel before clearing, then sends the review request", async () => {
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    await clickReview();

    expect(chat.clear).toHaveBeenCalled();
    expect(chat.sendMessage).toHaveBeenCalledWith({
      parts: [{ type: "text", text: "Review Senior Engineer Resume" }],
    });

    // Opening first is what stops a failed clear from leaving a dead button.
    const openOrder = chat.open.mock.invocationCallOrder[0];
    const clearOrder = chat.clear.mock.invocationCallOrder[0];
    const sendOrder = chat.sendMessage.mock.invocationCallOrder[0];
    expect(openOrder).toBeLessThan(clearOrder);
    expect(clearOrder).toBeLessThan(sendOrder);
  });

  it("still opens and sends when the clear fails", async () => {
    chat.clear.mockRejectedValue(new Error("offline"));
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    await clickReview();

    expect(chat.open).toHaveBeenCalled();
    expect(chat.sendMessage).toHaveBeenCalled();
  });

  it("asks before wiping a conversation with a pending approval", async () => {
    chat.approvalPending = true;
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    await clickReview();

    expect(
      screen.getByText(/waiting for your approval/i),
    ).toBeInTheDocument();
    expect(chat.clear).not.toHaveBeenCalled();
    expect(chat.sendMessage).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: /clear and review/i }),
    );
    expect(chat.clear).toHaveBeenCalled();
    expect(chat.sendMessage).toHaveBeenCalledWith({
      parts: [{ type: "text", text: "Review Senior Engineer Resume" }],
    });
  });

  it("leaves the pending approval alone when the confirm is cancelled", async () => {
    chat.approvalPending = true;
    render(<ResumeContainer resume={resume} defaultResumeId={null} />);
    await clickReview();
    await userEvent.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(chat.clear).not.toHaveBeenCalled();
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(chat.open).not.toHaveBeenCalled();
  });
});

// Local test pass before opening access (SKD-70): a resume made from a file has
// no sections, and its page was an empty screen under the title. The hint points
// at the file — the thing the person actually has — and says nothing about
// filling sections by hand.
describe("ResumeContainer — a resume made from a file, with nothing else yet", () => {
  const fromFile: Resume = {
    id: "r2",
    title: "PR1",
    File: { id: "f1", fileName: "pr1.pdf", fileType: "resume", filePath: "/files/pr1.pdf" },
  };

  it("tells the person to open the file", () => {
    render(<ResumeContainer resume={fromFile} defaultResumeId={null} />);
    expect(screen.getByText(/made from a file/i)).toBeInTheDocument();
  });

  it("paired: a resume with no file gets no such hint", () => {
    render(<ResumeContainer resume={{ id: "r3", title: "Empty" }} defaultResumeId={null} />);
    expect(screen.queryByText(/made from a file/i)).not.toBeInTheDocument();
  });
});

// Resume builder R3 (owner 2026-12-09): templates can be seen on a made-up
// sample before a single field is filled, and the one picked becomes the
// resume's own look — saved to the resume, as the live preview's pick is.
describe("ResumeContainer — the template gallery", () => {
  const empty: Resume = { id: "r9", title: "Empty resume" };

  beforeEach(() => {
    saveLook.mockClear();
  });

  it("is open to a resume with nothing filled in, and the pick is saved to the resume", async () => {
    render(<ResumeContainer resume={empty} defaultResumeId={null} />);
    await userEvent.click(screen.getByRole("button", { name: /^templates$/i }));
    const list = screen.getByRole("listbox", { name: /templates/i });
    await userEvent.click(within(list).getByRole("option", { name: /^Harvard\s*$/ }));
    await userEvent.click(screen.getByRole("button", { name: /use this template/i }));

    await waitFor(() => expect(saveLook).toHaveBeenCalled(), { timeout: 2000 });
    expect(saveLook).toHaveBeenLastCalledWith("r9", {
      ...RESUME_TEMPLATE_DEFAULTS.harvard,
      showPageNumbers: expect.any(Boolean),
    });
  });

  it("paired: is not there while «Шаблони резюме» is off", () => {
    render(
      <FeaturesProvider value={{ ...ALL_FEATURES_ON, resumeTemplates: false }}>
        <ResumeContainer resume={empty} defaultResumeId={null} />
      </FeaturesProvider>,
    );
    expect(screen.queryByRole("button", { name: /^templates$/i })).toBeNull();
  });
});

// R6 (D174): Word is offered in the export dialog only with «Шаблони резюме» on.
describe("ResumeContainer — export to Word", () => {
  const filled: Resume = {
    id: "r6",
    title: "Word resume",
    ContactInfo: { firstName: "Ada", lastName: "Lovelace" },
  } as Resume;

  const openExport = async () => {
    const menu = screen
      .getAllByRole("button")
      .find((b) => b.getAttribute("aria-haspopup") === "menu")!;
    await userEvent.click(menu);
    await userEvent.click(await screen.findByRole("menuitem", { name: /export to pdf/i }));
  };

  it("offers PDF or Word with the switch on", async () => {
    render(<ResumeContainer resume={filled} defaultResumeId={null} />);
    const menu = screen
      .getAllByRole("button")
      // The resume's actions, not the language menu beside its title.
      .find((b) => b.getAttribute("aria-haspopup") === "menu" && !b.getAttribute("aria-label")?.includes("language"))!;
    await userEvent.click(menu);
    expect(await screen.findByRole("menuitem", { name: "Export to PDF or Word" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Export to PDF or Word" }));
    expect(await screen.findByRole("radiogroup", { name: "File format" })).toBeInTheDocument();
  });

  it("paired: PDF only with the switch off", async () => {
    render(
      <FeaturesProvider value={{ ...ALL_FEATURES_ON, resumeTemplates: false }}>
        <ResumeContainer resume={filled} defaultResumeId={null} />
      </FeaturesProvider>,
    );
    await openExport();
    expect(screen.queryByRole("menuitem", { name: /word/i })).toBeNull();
    expect(await screen.findByRole("heading", { name: "Export to PDF" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "File format" })).toBeNull();
  });
});
