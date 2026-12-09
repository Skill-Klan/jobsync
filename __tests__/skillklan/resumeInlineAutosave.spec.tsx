// Requirement — resume builder R2b (owner «Так, R2», 2026-12-09): with
// «Шаблони резюме» on, an entry is edited in the page and saves by itself —
// no Save button:
//   · a change is saved once typing stops — one save for a burst of keys;
//   · a value the form's rules reject is not sent, and the student is told so;
//   · «Готово» saves what is left at once and closes the editor;
//   · closing the page within the pause does not lose the change;
//   · a failed save is reported and the editor stays open;
//   · opening and closing without a change saves nothing;
//   · the dialog (adding, or the switch off) keeps its Save button and
//     never saves by itself.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const saveResumeProject = vi.fn();
vi.mock("@/actions/profile/resumeExtras", () => ({
  saveResumeProject: (d: unknown) => saveResumeProject(d),
  saveResumeLanguage: vi.fn(),
  saveResumeVolunteering: vi.fn(),
  deleteResumeEntry: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

import { ResumeExtraDialog } from "@/components/profile/ResumeExtras";
import { AUTOSAVE_DEBOUNCE_MS } from "@/components/profile/form-shell/useInlineAutosave";

const entry = { id: "p1", name: "Bookstore API tests" };
const PAUSE = AUTOSAVE_DEBOUNCE_MS + 1500;

const open = (inline: boolean, onOpenChange = vi.fn()) => {
  const view = render(
    <ResumeExtraDialog
      inline={inline}
      resumeId="r1"
      target={{ kind: "project", entry }}
      onOpenChange={onOpenChange}
    />,
  );
  return { ...view, onOpenChange };
};
const nameField = () => screen.getByLabelText("Project name");
const retype = async (text: string) => {
  await userEvent.clear(nameField());
  await userEvent.type(nameField(), text);
};

beforeEach(() => {
  saveResumeProject.mockReset();
  saveResumeProject.mockResolvedValue({ success: true });
});

it("saves once, with the new value, after typing stops", async () => {
  open(true);
  await retype("Bookstore UI tests");
  expect(saveResumeProject).not.toHaveBeenCalled();
  await waitFor(() => expect(saveResumeProject).toHaveBeenCalledTimes(1), { timeout: PAUSE });
  expect(saveResumeProject.mock.calls[0][0]).toMatchObject({ id: "p1", resumeId: "r1", name: "Bookstore UI tests" });
  expect(await screen.findByRole("status")).toHaveTextContent("Saved");
  expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
});

it("does not send a value the form rejects, and says why", async () => {
  open(true);
  await retype("B");
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/not saved/i), { timeout: PAUSE });
  expect(saveResumeProject).not.toHaveBeenCalled();
});

it("Done saves the change at once and closes the editor", async () => {
  const { onOpenChange } = open(true);
  await retype("Bookstore UI tests");
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(saveResumeProject).toHaveBeenCalledTimes(1);
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("leaving within the pause still saves the change", async () => {
  const { unmount } = open(true);
  await retype("Bookstore UI tests");
  unmount();
  await waitFor(() => expect(saveResumeProject).toHaveBeenCalledTimes(1));
  expect(saveResumeProject.mock.calls[0][0]).toMatchObject({ name: "Bookstore UI tests" });
});

it("a failed save is reported and Done keeps the editor open", async () => {
  saveResumeProject.mockResolvedValue({ success: false, message: "x" });
  const { onOpenChange } = open(true);
  await retype("Bookstore UI tests");
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByRole("status")).toHaveTextContent(/could not save/i);
  expect(onOpenChange).not.toHaveBeenCalledWith(false);
});

it("opening and closing without a change saves nothing", async () => {
  const { onOpenChange } = open(true);
  await new Promise((r) => setTimeout(r, AUTOSAVE_DEBOUNCE_MS + 300));
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(saveResumeProject).not.toHaveBeenCalled();
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("the dialog keeps its Save button and does not save by itself", async () => {
  open(false);
  const dialog = screen.getByRole("dialog");
  await retype("Bookstore UI tests");
  await new Promise((r) => setTimeout(r, AUTOSAVE_DEBOUNCE_MS + 500));
  expect(saveResumeProject).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saveResumeProject).toHaveBeenCalledTimes(1));
});
