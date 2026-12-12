// Requirement — owner 2026-12-09 («Так, R1»), behind «Шаблони резюме» (D171):
//   · switch on: «Додати розділ» offers a project, a language and volunteering,
//     and the resume page shows what the student wrote there, with edit buttons;
//   · switch off: none of it is offered or shown, and the PDF export gets the
//     resume without those sections — they stay in the database, only hidden.
//   · the other sections are not touched either way.
//   · the add dialog tells the student to write in the resume's language
//     (D176 replaced D169's English only).
import { render, screen, waitFor, within } from "@testing-library/react";
import { AUTOSAVE_DEBOUNCE_MS } from "@/components/profile/form-shell/useInlineAutosave";
import userEvent from "@testing-library/user-event";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON, type FeatureFlags } from "@/skillklan/features";
import { SectionType, type Resume } from "@/models/profile.model";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/dashboard/profile",
}));
vi.mock("@/actions/profile.actions", () => ({
  deleteResumeById: vi.fn(),
  setDefaultResume: vi.fn(),
  deleteCertification: vi.fn(),
  deleteSkillsSection: vi.fn(),
  addContactInfo: vi.fn(),
  updateContactInfo: vi.fn(),
  addResumeSummary: vi.fn(),
  updateResumeSummary: vi.fn(),
  addExperience: vi.fn(),
  updateExperience: vi.fn(),
  addEducation: vi.fn(),
  updateEducation: vi.fn(),
  addCertification: vi.fn(),
  updateCertification: vi.fn(),
  addSkillsSection: vi.fn(),
  updateSkillsSection: vi.fn(),
}));
vi.mock("@/actions/profile/resumeExtras", () => ({
  saveResumeProject: vi.fn(),
  saveResumeLanguage: vi.fn(),
  saveResumeVolunteering: vi.fn(),
  deleteResumeEntry: vi.fn(),
}));
vi.mock("@/actions/userSettings.actions", () => ({ getUserSettings: vi.fn(async () => ({ success: false })) }));
vi.mock("@/actions/resumeImport.actions", () => ({ resolveImportCard: vi.fn() }));
vi.mock("@/actions/company.actions", () => ({ getAllCompanies: vi.fn(async () => []) }));
vi.mock("@/actions/jobtitle.actions", () => ({ getAllJobTitles: vi.fn(async () => []) }));
vi.mock("@/actions/jobLocation.actions", () => ({ getAllJobLocations: vi.fn(async () => []) }));
vi.mock("@/actions/tag.actions", () => ({ getAllTags: vi.fn(async () => []) }));
vi.mock("@/utils/ai.utils", () => ({ checkOllamaConnection: vi.fn(async () => ({ isConnected: false })) }));
vi.mock("@/components/agent/AgentChatProvider", () => ({
  useAgentChat: () => ({ open: vi.fn(), sendMessage: vi.fn(), clear: vi.fn(async () => {}), approvalPending: false }),
}));
// What the export dialog is handed is what goes into the PDF.
const exported: { resume?: Resume } = {};
vi.mock("@/components/profile/ExportPdfDialog", () => ({
  ExportPdfDialog: ({ resume }: { resume: Resume }) => {
    exported.resume = resume;
    return null;
  },
}));

import ResumeContainer from "@/components/profile/ResumeContainer";

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
});

const flags = (resumeTemplates: boolean): FeatureFlags => ({ ...ALL_FEATURES_ON, resumeTemplates });

const resume: Resume = {
  id: "r1",
  title: "QA",
  ResumeSections: [
    { id: "s-cert", resumeId: "r1", sectionTitle: "Certifications", sectionType: SectionType.CERTIFICATION, licenseOrCertifications: [{ id: "c1", title: "QA Manual Course", organization: "SkillKlan" }] },
    { id: "s-p", resumeId: "r1", sectionTitle: "Projects", sectionType: SectionType.PROJECT, projects: [{ id: "p1", name: "Bookstore API tests" }] },
    { id: "s-l", resumeId: "r1", sectionTitle: "Languages", sectionType: SectionType.LANGUAGE, languages: [{ id: "l1", name: "English", level: "B2" }] },
    { id: "s-v", resumeId: "r1", sectionTitle: "Volunteering", sectionType: SectionType.VOLUNTEERING, volunteering: [{ id: "v1", organization: "Kyiv Food Bank", role: "Coordinator", startDate: new Date("2024-05-01") }] },
  ],
} as Resume;

const renderPage = (on: boolean) =>
  render(
    <FeaturesProvider value={flags(on)}>
      <ResumeContainer resume={resume} defaultResumeId={null} />
    </FeaturesProvider>,
  );

const menuItems = async () => {
  await userEvent.click(screen.getByRole("button", { name: /add section/i }));
  return screen.getAllByRole("menuitem").map((i) => i.textContent);
};

describe.each([
  [false, 0],
  [true, 1],
])("«Шаблони резюме» = %s", (on, shown) => {
  beforeEach(() => {
    exported.resume = undefined;
  });

  it(`offers a project, a language and volunteering: ${shown ? "yes" : "no"}; the other sections stay`, async () => {
    renderPage(on);
    const items = await menuItems();
    for (const label of ["Add Project", "Add Language", "Add Volunteering"]) {
      expect(items.filter((i) => i === label)).toHaveLength(shown);
    }
    expect(items).toContain("Add Certification / License");
  });

  it(`shows what was written: ${shown ? "yes" : "no"}; certifications stay`, () => {
    renderPage(on);
    for (const text of ["Bookstore API tests", "Kyiv Food Bank", "English — B2 — Upper-intermediate"]) {
      expect(screen.queryAllByText(text)).toHaveLength(shown);
    }
    expect(screen.getByText("QA Manual Course")).toBeInTheDocument();
  });

  it(`hands the PDF export the R1 sections: ${shown ? "yes" : "no"}`, () => {
    renderPage(on);
    const types = exported.resume?.ResumeSections?.map((s) => s.sectionType) ?? [];
    expect(types.filter((t) => [SectionType.PROJECT, SectionType.LANGUAGE, SectionType.VOLUNTEERING].includes(t))).toHaveLength(on ? 3 : 0);
    expect(types).toContain(SectionType.CERTIFICATION);
  });
});

it("the add dialog asks for the resume's language and opens with an empty form", async () => {
  renderPage(true);
  await menuItems();
  await userEvent.click(screen.getByRole("menuitem", { name: "Add Project" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(/write in this resume's language/i)).toBeInTheDocument();
  expect(within(dialog).queryByText(/write in English/i)).toBeNull();
  expect(within(dialog).getByLabelText("Project name")).toHaveValue("");
});

// R2b (owner 2026-12-09): with the switch on, an entry is edited in the page
// under its card — not in a dialog — beside the live preview.
it("Edit on a card opens that entry's form in the page, not in a dialog", async () => {
  renderPage(true);
  const card = screen.getByText("Bookstore API tests").closest("div[class*='rounded']") as HTMLElement;
  await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  const editor = screen.getByRole("region", { name: "Edit Project" });
  expect(within(editor).getByLabelText("Project name")).toHaveValue("Bookstore API tests");
});

// R2b (owner 2026-12-09): the other sections are edited in the page too while
// the switch is on, and still in a dialog while it is off; the page says how
// ready the resume is only with the switch on.
describe("R2b: editing in the page and readiness", () => {
  const withContacts = {
    ...resume,
    ContactInfo: { id: "ci", resumeId: "r1", firstName: "Olena", lastName: "Koval", headline: "QA Engineer", email: "o@example.com", phone: "+380501234567" },
  } as Resume;
  const renderWith = (on: boolean) =>
    render(
      <FeaturesProvider value={flags(on)}>
        <ResumeContainer resume={withContacts} defaultResumeId={null} />
      </FeaturesProvider>,
    );
  const editContacts = async () => {
    const card = screen.getByText("QA Engineer").closest("div[class*='rounded']") as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: /edit/i }));
  };

  it("switch on: contacts open in the page with their values", async () => {
    renderWith(true);
    await editContacts();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const editor = screen.getByRole("region", { name: /edit contact/i });
    expect(within(editor).getByLabelText(/first name/i)).toHaveValue("Olena");
  });

  it("switch on: opening contacts saves nothing; a change is saved by itself", async () => {
    const { updateContactInfo } = await import("@/actions/profile.actions");
    vi.mocked(updateContactInfo).mockReset();
    vi.mocked(updateContactInfo).mockResolvedValue({ success: true } as never);
    renderWith(true);
    await editContacts();
    await new Promise((r) => setTimeout(r, AUTOSAVE_DEBOUNCE_MS + 400));
    expect(updateContactInfo).not.toHaveBeenCalled();
    const editor = screen.getByRole("region", { name: /edit contact/i });
    await userEvent.type(within(editor).getByLabelText(/headline|position/i), " Lead");
    await waitFor(() => expect(updateContactInfo).toHaveBeenCalledTimes(1), { timeout: AUTOSAVE_DEBOUNCE_MS + 1500 });
    expect(vi.mocked(updateContactInfo).mock.calls[0][0]).toMatchObject({ id: "ci", headline: "QA Engineer Lead" });
  });

  it("switch off: contacts open in a dialog, as before", async () => {
    renderWith(false);
    await editContacts();
    expect(within(screen.getByRole("dialog")).getByLabelText(/first name/i)).toHaveValue("Olena");
  });

  it("readiness is shown only with the switch on", () => {
    const { unmount } = renderWith(true);
    // Contacts and projects (in place of experience) are there: 2 of 5.
    expect(screen.getByText("Your resume is 40% ready")).toBeInTheDocument();
    unmount();
    renderWith(false);
    expect(screen.queryByText(/your resume is/i)).not.toBeInTheDocument();
  });
});
