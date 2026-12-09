// Requirement — owner 2026-12-09 («Так, R1»), behind «Шаблони резюме» (D171):
//   · switch on: «Додати розділ» offers a project, a language and volunteering,
//     and the resume page shows what the student wrote there, with edit buttons;
//   · switch off: none of it is offered or shown, and the PDF export gets the
//     resume without those sections — they stay in the database, only hidden.
//   · the other sections are not touched either way.
//   · the add dialog tells the student to write in English (D169).
import { render, screen, within } from "@testing-library/react";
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

it("the add dialog asks for English and opens with an empty form", async () => {
  renderPage(true);
  await menuItems();
  await userEvent.click(screen.getByRole("menuitem", { name: "Add Project" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(/write in English/i)).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Project name")).toHaveValue("");
});

it("Edit on a card opens the form with that entry", async () => {
  renderPage(true);
  const card = screen.getByText("Bookstore API tests").closest("div[class*='rounded']") as HTMLElement;
  await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
  expect(within(screen.getByRole("dialog")).getByLabelText("Project name")).toHaveValue("Bookstore API tests");
});
