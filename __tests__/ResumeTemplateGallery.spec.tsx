// Requirement — resume builder R3, owner 2026-12-09: «треба додати превʼю щоб
// вигляд резюме можна було подивитись не заповнюючи своїми данними і вибрати
// шаблон який подобається».
//   - the gallery lists every template the builder offers;
//   - whatever template is looked at is drawn on the made-up sample resume at
//     that template's own defaults — never on the person's resume, which may
//     be empty;
//   - looking changes nothing; "Use this template" hands the choice back once
//     and closes the gallery.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const generate = vi.fn(async (_resume: unknown, settings: { template: string }) => ({
  blob: new Blob([settings.template]),
  filename: `${settings.template}.pdf`,
}));
vi.mock("@/components/profile/resume-pdf", () => ({
  generateResumePdfBlob: (r: unknown, s: { template: string }) => generate(r, s),
}));
// pdf.js does not run in jsdom; the pane says which PDF it was handed.
vi.mock("@/components/pdf-export/PdfPreviewPane", () => ({
  PdfPreviewPane: ({ blob }: { blob: Blob | null }) => (
    <div data-testid="pane">{blob ? "drawn" : "empty"}</div>
  ),
}));

import { ResumeTemplateGallery } from "@/components/profile/resume-container/ResumeTemplateGallery";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";
import { RESUME_CATALOG } from "@/models/resumeCatalog.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";

const lastTemplate = () => generate.mock.calls.at(-1)?.[1].template;

function open(current: "simple" | "harvard" = "simple", language?: string) {
  const onChoose = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ResumeTemplateGallery
      open
      onOpenChange={onOpenChange}
      current={current}
      onChoose={onChoose}
      language={language}
    />,
  );
  return { onChoose, onOpenChange };
}

// A template's own row: its name, then the "yours" mark on the current one.
const named = (name: string) =>
  new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(yours)?$`);
const list = () => screen.getByRole("listbox", { name: /templates/i });

describe("ResumeTemplateGallery", () => {
  beforeEach(() => {
    generate.mockClear();
  });

  it("lists every template the builder offers", () => {
    open();
    const options = within(list()).getAllByRole("option");
    expect(options).toHaveLength(Object.keys(RESUME_TEMPLATE_DEFAULTS).length);
    for (const tpl of RESUME_CATALOG) {
      expect(within(list()).getByRole("option", { name: named(tpl.name.en) })).toBeInTheDocument();
    }
  });

  it("opens on the resume's own template, drawn on the sample at its defaults", async () => {
    open("harvard");
    expect(within(list()).getByRole("option", { selected: true })).toHaveAccessibleName(named("Harvard"));
    await waitFor(() => expect(generate).toHaveBeenCalled());
    const [resume, settings] = generate.mock.calls.at(-1)!;
    expect(resume).toEqual({ ...SAMPLE_RESUME, language: "en" });
    expect(settings).toEqual(RESUME_TEMPLATE_DEFAULTS.harvard);
    await waitFor(() => expect(screen.getByTestId("pane")).toHaveTextContent("drawn"));
  });

  // A Ukrainian resume sees the templates with Ukrainian headings, dates and
  // levels — what its own PDF will have (R7, D177; retro review of R3).
  it("draws the sample in the resume's language", async () => {
    open("harvard", "uk");
    await waitFor(() => expect(generate).toHaveBeenCalled());
    expect(generate.mock.calls.at(-1)![0]).toEqual({ ...SAMPLE_RESUME, language: "uk" });
  });

  it("draws whichever template is looked at, without choosing it", async () => {
    const { onChoose } = open();
    await userEvent.click(within(list()).getByRole("option", { name: named("QA Engineer") }));
    await waitFor(() => expect(lastTemplate()).toBe("junior-qa"));
    expect(generate.mock.calls.at(-1)![0]).toEqual({ ...SAMPLE_RESUME, language: "en" });
    expect(generate.mock.calls.at(-1)![1]).toEqual(RESUME_TEMPLATE_DEFAULTS["junior-qa"]);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("hands back the template looked at and closes", async () => {
    const { onChoose, onOpenChange } = open();
    await userEvent.click(within(list()).getByRole("option", { name: named("Career change") }));
    await userEvent.click(screen.getByRole("button", { name: /use this template/i }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith("career-change");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not offer to choose the template the resume already has", () => {
    open("harvard");
    expect(screen.queryByRole("button", { name: /use this template/i })).toBeNull();
    expect(screen.getByText(/current template/i)).toBeInTheDocument();
  });

  it("says the sample is made up and the resume is untouched until chosen", () => {
    open();
    expect(screen.getByText(/made-up sample/i)).toBeInTheDocument();
  });
});
