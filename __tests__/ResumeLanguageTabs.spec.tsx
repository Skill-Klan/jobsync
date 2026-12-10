// Requirement — resume builder R7 (D179, owner «А1, вкладки UA/EN»,
// 2026-12-10): one resume, a tab for each language in its header.
//   - the language it is written in is the selected tab; a resume made before
//     languages is English (D169);
//   - a language with a version is a tab that opens it;
//   - a language without one is «+ English» / «+ Українська», which makes that
//     version and opens it;
//   - until there is a version, the resume's own language can be changed;
//   - nothing of this while «Шаблони резюме» is off;
//   - the version being edited shows the same entry of the original in grey.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionType, type Resume } from "@/models/profile.model";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), refresh, push }),
}));
const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("@/lib/toast", () => ({
  toastError: (...a: unknown[]) => toastError(...a),
  toastSuccess: (...a: unknown[]) => toastSuccess(...a),
}));
const createResumeTranslation = vi.fn();
const setResumeLanguage = vi.fn();
vi.mock("@/actions/profile.actions", () => ({
  deleteResumeById: vi.fn(),
  deleteCertification: vi.fn(),
  deleteSkillsSection: vi.fn(),
  setDefaultResume: vi.fn(),
  createResumeTranslation: (...a: unknown[]) => createResumeTranslation(...a),
  setResumeLanguage: (...a: unknown[]) => setResumeLanguage(...a),
}));
vi.mock("@/components/agent/AgentChatProvider", () => ({
  useAgentChat: () => ({ open: vi.fn(), sendMessage: vi.fn(), clear: vi.fn(), approvalPending: false }),
}));
vi.mock("@/actions/resumeImport.actions", () => ({ resolveImportCard: vi.fn() }));
vi.mock("@/actions/userSettings.actions", () => ({ getUserSettings: vi.fn(async () => ({ success: false })) }));
vi.mock("@/utils/ai.utils", () => ({ checkOllamaConnection: vi.fn(async () => ({ isConnected: false })) }));
vi.mock("@/components/profile/AddResumeSection", () => ({ default: () => null }));
vi.mock("@/actions/profile/resumeLook", () => ({ saveResumeExportSettings: vi.fn(async () => ({ success: true })) }));
vi.mock("@/components/profile/resume-pdf", () => ({
  generateResumePdfBlob: async () => ({ blob: new Blob(["x"]), filename: "x.pdf" }),
}));
vi.mock("@/components/pdf-export/PdfPreviewPane", () => ({ PdfPreviewPane: () => <div data-testid="pane" /> }));
vi.mock("@/components/profile/AddExperience", () => ({ default: () => <div data-testid="experience-form" /> }));
vi.mock("@/components/profile/AddResumeSummary", () => ({ default: () => <div data-testid="summary-form" /> }));

import ResumeContainer from "@/components/profile/ResumeContainer";
import { ResumeInlineEditor } from "@/components/profile/resume-container/ResumeInlineEditor";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON } from "@/skillklan/features";

const languages = () => screen.getByRole("navigation", { name: "Resume language" });

beforeEach(() => {
  vi.clearAllMocks();
});

const current = () => {
  const nav = screen.getByRole("navigation", { name: "Resume language" });
  const marked = nav.querySelector('[aria-current="page"]');
  expect(marked).not.toBeNull();
  return marked as HTMLElement;
};

describe("the resume's language tabs (R7, D179)", () => {
  it("a resume made before languages is English, with «+ Українська» that makes and opens that version", async () => {
    createResumeTranslation.mockResolvedValue({ success: true, data: { id: "ua1", language: "uk", created: true } });
    render(<ResumeContainer resume={{ id: "r1", title: "QA" }} defaultResumeId={null} />);
    expect(languages()).toBeInTheDocument();
    expect(current()).toHaveTextContent("EN");
    await userEvent.click(screen.getByRole("button", { name: "+ Українська" }));
    expect(createResumeTranslation).toHaveBeenCalledWith("r1");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/profile/resume/ua1"));
    expect(toastSuccess).toHaveBeenCalled();
  });

  it("a Ukrainian resume with its English version: UA selected, EN opens the version", async () => {
    render(
      <ResumeContainer
        resume={{ id: "r1", title: "QA", language: "uk", translation: { id: "en1", language: "en" } }}
        defaultResumeId={null}
      />,
    );
    expect(current()).toHaveTextContent("UA");
    expect(screen.getByRole("link", { name: "EN" })).toHaveAttribute("href", "/dashboard/profile/resume/en1");
    expect(screen.queryByRole("button", { name: /^\+ / })).toBeNull();
    // A paired resume keeps its language: no menu to change it.
    expect(screen.queryByRole("button", { name: "Change this resume's language" })).toBeNull();
  });

  it("the English version leads back to its Ukrainian original", async () => {
    render(
      <ResumeContainer
        resume={{ id: "en1", title: "QA (EN)", language: "en", translationOfId: "r1", translationOf: { id: "r1", language: "uk" } }}
        defaultResumeId={null}
      />,
    );
    expect(current()).toHaveTextContent("EN");
    expect(screen.getByRole("link", { name: "UA" })).toHaveAttribute("href", "/dashboard/profile/resume/r1");
    // What this page is and what to do here stays on it, not only in a toast.
    expect(screen.getByRole("note")).toHaveTextContent(/English version of the resume/);
  });

  it("a resume on its own can change its language", async () => {
    setResumeLanguage.mockResolvedValue({ success: true });
    render(<ResumeContainer resume={{ id: "r1", title: "QA", language: "en" }} defaultResumeId={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Change this resume's language" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Українська" }));
    expect(setResumeLanguage).toHaveBeenCalledWith("r1", "uk");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("says so and stays put when the version cannot be made", async () => {
    createResumeTranslation.mockResolvedValue({ success: false, message: "nope" });
    render(<ResumeContainer resume={{ id: "r1", title: "QA", language: "uk" }} defaultResumeId={null} />);
    await userEvent.click(screen.getByRole("button", { name: "+ English" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("nope"));
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("paired: no language tabs while «Шаблони резюме» is off", () => {
    render(
      <FeaturesProvider value={{ ...ALL_FEATURES_ON, resumeTemplates: false }}>
        <ResumeContainer resume={{ id: "r1", title: "QA", language: "uk" }} defaultResumeId={null} />
      </FeaturesProvider>,
    );
    expect(screen.queryByRole("navigation", { name: "Resume language" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ English" })).toBeNull();
  });
});

describe("the original beside the translation (R7, D179)", () => {
  const job = (id: string, title: string, company: string, description: string) =>
    ({
      id,
      jobTitle: { id: title, label: title, value: title },
      Company: { id: company, label: company, value: company },
      location: { id: "l", label: "Kyiv", value: "kyiv" },
      startDate: new Date("2024-02-01"),
      endDate: null,
      description,
    }) as any;
  const original: Resume = {
    id: "r1",
    title: "QA",
    language: "uk",
    ResumeSections: [
      {
        resumeId: "r1",
        sectionTitle: "Досвід роботи",
        sectionType: SectionType.EXPERIENCE,
        workExperiences: [
          job("u1", "QA-інженер", "Приклад Апс", "<ul><li>300 тест-кейсів</li></ul>"),
          job("u2", "Тестувальник", "Приклад Софт", "<p>Автоматизував API-перевірки</p>"),
        ],
      },
      { resumeId: "r1", sectionTitle: "Про себе", sectionType: SectionType.SUMMARY, summary: { content: "<p>Три роки в QA.</p>" } as any },
    ],
  };
  const version: Resume = {
    id: "en1",
    title: "QA (EN)",
    language: "en",
    translationOfId: "r1",
    ResumeSections: [
      {
        id: "s-exp",
        resumeId: "en1",
        sectionTitle: "Experience",
        sectionType: SectionType.EXPERIENCE,
        workExperiences: [job("e1", "QA Engineer", "Example Apps", ""), job("e2", "Tester", "Example Soft", "")],
      },
    ],
  };
  const second = { ...version.ResumeSections![0], workExperiences: [version.ResumeSections![0].workExperiences![1]] };

  it("shows the same entry of the original in grey above the form", () => {
    render(
      <ResumeInlineEditor
        resumeId="en1"
        target={{ kind: "experience", section: second }}
        onClose={() => {}}
        resume={version}
        original={original}
      />,
    );
    const hint = screen.getByTestId("resume-original");
    expect(hint).toHaveTextContent("Original (UA)");
    expect(hint).toHaveTextContent("Тестувальник — Приклад Софт");
    expect(hint).toHaveTextContent("Автоматизував API-перевірки");
    expect(hint).not.toHaveTextContent("QA-інженер");
    expect(screen.getByTestId("experience-form")).toBeInTheDocument();
  });

  it("shows the original summary as text, not markup", () => {
    render(
      <ResumeInlineEditor
        resumeId="en1"
        target={{ kind: "summary", section: { resumeId: "en1", sectionTitle: "Summary", sectionType: SectionType.SUMMARY } }}
        onClose={() => {}}
        resume={version}
        original={original}
      />,
    );
    expect(screen.getByTestId("resume-original")).toHaveTextContent("Три роки в QA.");
    expect(screen.getByTestId("resume-original")).not.toHaveTextContent("<p>");
  });

  it("shows nothing when the versions no longer line up: an entry deleted in one", () => {
    const fewer: Resume = {
      ...version,
      ResumeSections: [{ ...version.ResumeSections![0], workExperiences: [version.ResumeSections![0].workExperiences![1]] }],
    };
    render(
      <ResumeInlineEditor resumeId="en1" target={{ kind: "experience", section: second }} onClose={() => {}} resume={fewer} original={original} />,
    );
    expect(screen.queryByTestId("resume-original")).toBeNull();
    expect(screen.getByTestId("experience-form")).toBeInTheDocument();
  });

  it("shows nothing when the entry in that place has other dates", () => {
    const moved: Resume = {
      ...version,
      ResumeSections: [
        {
          ...version.ResumeSections![0],
          workExperiences: [
            version.ResumeSections![0].workExperiences![0],
            { ...version.ResumeSections![0].workExperiences![1], startDate: new Date("2021-03-01") },
          ],
        },
      ],
    };
    const target = { ...second, workExperiences: [moved.ResumeSections![0].workExperiences![1]] };
    render(<ResumeInlineEditor resumeId="en1" target={{ kind: "experience", section: target }} onClose={() => {}} resume={moved} original={original} />);
    expect(screen.queryByTestId("resume-original")).toBeNull();
  });

  it("paired: no hint on a resume that is not a version", () => {
    render(
      <ResumeInlineEditor resumeId="r1" target={{ kind: "experience", section: second }} onClose={() => {}} resume={version} original={null} />,
    );
    expect(screen.queryByTestId("resume-original")).toBeNull();
    expect(screen.getByTestId("experience-form")).toBeInTheDocument();
  });
});
