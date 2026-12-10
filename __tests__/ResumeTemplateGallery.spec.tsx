// Requirement — resume builder R3, owner 2026-12-09: «треба додати превʼю щоб
// вигляд резюме можна було подивитись не заповнюючи своїми данними і вибрати
// шаблон який подобається».
//   - the gallery lists every template the builder offers;
//   - whatever template is looked at is drawn on the made-up sample resume at
//     that template's own defaults — never on the person's resume, which may
//     be empty;
//   - looking changes nothing; "Use this template" hands the choice back once
//     and closes the gallery.
// Owner's decisions D170/D175: the catalog has 30 templates plus the two basic
// ones («Простий», «Професійний») — 32 in all. D172: a list and a large view.
// Retro review of R3: every opening starts on the resume's own template; the
// large view names the template it shows; the list is one Tab stop walked with
// the arrows; a failed preview can be tried again; choosing a template brings
// its own font and spacing, and the note says so.
import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const generate = vi.fn(async (_resume: unknown, settings: { template: string }) => ({
  blob: new Blob([settings.template]),
  filename: `${settings.template}.pdf`,
}));
vi.mock("@/components/profile/resume-pdf", () => ({
  generateResumePdfBlob: (r: unknown, s: { template: string }) => generate(r, s),
}));
// pdf.js does not run in jsdom (and the stubbed ResizeObserver never gives the
// real pane a size, so it never tries): the probe says which PDF the pane was
// handed, and the real pane renders its heading, error and retry around it.
vi.mock("@/components/pdf-export/PdfPreviewPane", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/pdf-export/PdfPreviewPane")>();
  return {
    PdfPreviewPane: (props: Parameters<typeof actual.PdfPreviewPane>[0]) => (
      <>
        <div data-testid="pane">{props.blob ? "drawn" : "empty"}</div>
        <div data-testid="real-pane">
          <actual.PdfPreviewPane {...props} />
        </div>
      </>
    ),
  };
});

import { ResumeTemplateGallery } from "@/components/profile/resume-container/ResumeTemplateGallery";
import { RESUME_TEMPLATE_DEFAULTS, type ResumeLayout } from "@/models/resumeExport.model";
import { RESUME_CATALOG } from "@/models/resumeCatalog.model";
import { SAMPLE_RESUME } from "@/models/resumeSample";
import { setTestLocale } from "./helpers/i18n";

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

// A template's own row: its name, then the "current" mark on the resume's one.
const named = (name: string) =>
  new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(current)?$`);
const list = () => screen.getByRole("listbox", { name: /templates/i });

describe("ResumeTemplateGallery", () => {
  const scrolled = vi.fn();
  beforeEach(() => {
    generate.mockClear();
    scrolled.mockClear();
    // jsdom has no scrollIntoView; record which element asked to be shown.
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this);
    };
  });

  it("lists every template the builder offers: 30 from the catalog and the 2 basic ones (D170, D175)", () => {
    open();
    const options = within(list()).getAllByRole("option");
    expect(options).toHaveLength(32);
    expect(within(list()).getByRole("option", { name: named("Simple") })).toBeInTheDocument();
    expect(within(list()).getByRole("option", { name: named("Professional") })).toBeInTheDocument();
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

  // Choosing re-seeds the font, size and spacing from the template's own
  // defaults (useResumeExportSettings); the note must not promise less.
  it("says choosing a template brings its own font, size and spacing", () => {
    open();
    const note = screen.getByText(/made-up sample/i);
    expect(note).toHaveTextContent(/font, size and spacing/i);
    expect(note).toHaveTextContent(/your data stays/i);
  });

  it("marks the resume's own template as current", () => {
    open("harvard");
    expect(within(list()).getByRole("option", { name: "Harvard current" })).toBeInTheDocument();
  });

  it("says the same in Ukrainian: «поточний», and the font and spacing the template brings", () => {
    setTestLocale("uk");
    try {
      open("harvard");
      expect(within(screen.getByRole("listbox", { name: "Шаблони" })).getByRole("option", { selected: true })).toHaveAccessibleName(/поточний$/);
      expect(screen.getByText(/вигадан/i)).toHaveTextContent(/шрифт, розмір і відступи/);
    } finally {
      setTestLocale("en");
    }
  });

  it("names the template it shows above the large view", async () => {
    open("harvard");
    const pane = screen.getByTestId("real-pane");
    expect(within(pane).getByText("Harvard")).toBeVisible();
    await userEvent.click(within(list()).getByRole("option", { name: named("QA Engineer") }));
    expect(within(pane).getByText("QA Engineer")).toBeVisible();
    expect(within(pane).queryByText("Harvard")).toBeNull();
  });

  // Retro review of R3: a reopened gallery went first to the template last
  // looked at — wrong row lit, "Use" offered, a PDF drawn for nobody.
  it("starts every opening on the resume's own template, not the one last looked at", async () => {
    function Host({ current }: { current: ResumeLayout }) {
      const [isOpen, setOpen] = useState(true);
      return (
        <>
          <button onClick={() => setOpen(true)}>reopen</button>
          <ResumeTemplateGallery open={isOpen} onOpenChange={setOpen} current={current} onChoose={vi.fn()} />
        </>
      );
    }
    render(<Host current="simple" />);
    await userEvent.click(within(list()).getByRole("option", { name: named("QA Engineer") }));
    await waitFor(() => expect(lastTemplate()).toBe("junior-qa"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    generate.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "reopen" }));
    expect(within(list()).getByRole("option", { selected: true })).toHaveAccessibleName(named("Simple"));
    expect(screen.queryByRole("button", { name: /use this template/i })).toBeNull();
    await waitFor(() => expect(generate).toHaveBeenCalled());
    // Past the preview's 250 ms debounce: nothing else gets drawn.
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(generate.mock.calls.map((c) => c[1].template)).toEqual(["simple"]);
  });

  describe("keyboard", () => {
    it("is one Tab stop: only the template looked at can be tabbed to", () => {
      open("harvard");
      const stops = within(list())
        .getAllByRole("option")
        .filter((o) => o.tabIndex === 0);
      expect(stops).toHaveLength(1);
      expect(stops[0]).toHaveAccessibleName(named("Harvard"));
    });

    it("opens with the resume's own template focused and scrolled into view", () => {
      open("harvard");
      const own = within(list()).getByRole("option", { name: named("Harvard") });
      expect(own).toHaveFocus();
      expect(scrolled).toHaveBeenCalledWith(own);
    });

    it("walks the list with the arrows, Home and End", async () => {
      open("simple");
      const options = within(list()).getAllByRole("option");
      const at = (i: number) => {
        expect(options[i]).toHaveFocus();
        expect(options[i]).toHaveAttribute("aria-selected", "true");
      };
      at(0);
      await userEvent.keyboard("{ArrowDown}");
      at(1);
      await userEvent.keyboard("{ArrowDown}");
      at(2);
      await userEvent.keyboard("{ArrowUp}");
      at(1);
      await userEvent.keyboard("{End}");
      at(options.length - 1);
      await userEvent.keyboard("{ArrowDown}");
      at(options.length - 1);
      await userEvent.keyboard("{Home}");
      at(0);
      await userEvent.keyboard("{ArrowUp}");
      at(0);
      await waitFor(() => expect(lastTemplate()).toBe("simple"));
    });
  });

  it("offers to try a failed preview again", async () => {
    generate.mockRejectedValueOnce(new Error("pdf failed"));
    open("harvard");
    const retry = await screen.findByRole("button", { name: /try again/i });
    expect(generate).toHaveBeenCalledTimes(1);
    await userEvent.click(retry);
    await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    expect(generate.mock.calls[1][1]).toEqual(RESUME_TEMPLATE_DEFAULTS.harvard);
    await waitFor(() => expect(screen.getByTestId("pane")).toHaveTextContent("drawn"));
    expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
    // The button is gone; focus goes back to the template in view, not the dialog.
    expect(within(list()).getByRole("option", { selected: true })).toHaveFocus();
  });

  // Footer room on a 375 px phone: the note is one short sentence pair.
  it.each(["en", "uk"] as const)("keeps the note short enough for a phone footer (%s)", (locale) => {
    setTestLocale(locale);
    try {
      open();
      const note = screen.getByText(locale === "en" ? /made-up sample/i : /вигаданий/i);
      expect(note.textContent!.length).toBeLessThanOrEqual(90);
    } finally {
      setTestLocale("en");
    }
  });

  // Closed by the page itself (not through the dialog), the next opening
  // still starts on the resume's own template, from its first render.
  it("starts on the resume's own template when the page itself closed the gallery", async () => {
    const props = { onOpenChange: vi.fn(), current: "simple" as const, onChoose: vi.fn() };
    const { rerender } = render(<ResumeTemplateGallery open {...props} />);
    await userEvent.click(within(list()).getByRole("option", { name: named("QA Engineer") }));
    await waitFor(() => expect(lastTemplate()).toBe("junior-qa"));
    rerender(<ResumeTemplateGallery open={false} {...props} />);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    generate.mockClear();
    rerender(<ResumeTemplateGallery open {...props} />);
    expect(within(list()).getByRole("option", { selected: true })).toHaveAccessibleName(named("Simple"));
    await waitFor(() => expect(generate).toHaveBeenCalled());
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(generate.mock.calls.map((c) => c[1].template)).toEqual(["simple"]);
  });
});
