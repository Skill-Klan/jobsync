// Requirement — owner 2026-12-03 (D141–D148), as the study plan shows a homework:
//   · the student: no document — «Додати документ», which starts it (D149: and
//     opens it in place — planHomeworkInlineUi.spec); a document — its tag, «Відкрити
//     документ» and «На всю сторінку»; «Здати завдання» asks first,
//     then the tag is «На перевірці» and the button is gone (D143);
//   · a student whose document has no mentor sees no «Здати завдання», but
//     «Ментора ще не призначено» (D147);
//   · the mentor attached to it: «Прийнято» ticks the homework's tasks at once
//     (D144, D145), «На доопрацювання» sends it back; both ask first;
//   · «змінено після здачі» when the document changed after hand-in (D146);
//   · the admin and the QA moderator: the tag only — no document, no buttons (D148);
//   · a refused action changes nothing and says why;
//   · no homework part (the «Документи» switch off) — nothing new under a homework.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

const plans = vi.hoisted(() => ({ setPlanItemDone: vi.fn(), setPlanItemNote: vi.fn(), setPlanSectionDone: vi.fn() }));
const homework = vi.hoisted(() => ({ startHomeworkDocument: vi.fn(), submitHomework: vi.fn(), reviewHomework: vi.fn(), openHomeworkDocument: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
const toasts = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/actions/plan.actions", () => plans);
vi.mock("@/actions/plan-homework.actions", () => homework);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/toast", () => toasts);

import PlanView, { type PlanWriter } from "@/components/plans/PlanView";
import type { HomeworkView, PlanItemView } from "@/skillklan/plans/tree";

const node = (id: string, kind: PlanItemView["kind"], children: PlanItemView[] = [], extra: Partial<PlanItemView> = {}): PlanItemView => ({
  id, kind, title: `T-${id}`, materialUrl: null, done: false, note: null, children, ...extra,
});
const hwView = (over: Partial<HomeworkView> = {}): HomeworkView => ({
  state: "none", documentId: null, submittedAt: null, changedAfterSubmit: false, hasMentor: true, canSubmit: false, canReview: false, ...over,
});
const planWith = (hw: HomeworkView | undefined) => [
  {
    id: "p", track: "manual", title: "QA",
    modules: [node("m", "module", [node("t", "topic", [node("hw", "homework", [node("k1", "homework_task"), node("k2", "homework_task")], hw ? { homework: hw } : {})])])],
  },
];
const mentorWriter = (): PlanWriter => ({
  done: vi.fn(), note: vi.fn(), section: vi.fn(),
  homework: { review: (itemId, decision) => homework.reviewHomework("entry", 1001, itemId, decision) },
});
const adminWriter = mentorWriter;

async function openTopic() {
  await userEvent.click(screen.getByText("T-t"));
  return screen.getByText("T-hw").closest("div.rounded-md") as HTMLElement;
}

beforeEach(() => {
  setTestLocale("uk");
  for (const f of [...Object.values(homework), router.push, toasts.toastError]) (f as ReturnType<typeof vi.fn>).mockReset();
});

describe("a homework in the student's own plan", () => {
  it("no document: «Додати документ» starts it; no tag yet", async () => {
    homework.startHomeworkDocument.mockResolvedValue({ success: true, data: { id: "doc-1", homework: hwView({ state: "work", documentId: "doc-1" }) } });
    homework.openHomeworkDocument.mockResolvedValue({ success: false, message: "—" });
    render(<PlanView plans={planWith(hwView())} />);
    const box = await openTopic();
    expect(within(box).queryByText("Є робота")).not.toBeInTheDocument();
    await userEvent.click(within(box).getByRole("button", { name: "Додати документ" }));
    expect(homework.startHomeworkDocument).toHaveBeenCalledWith("hw");
  });

  it("a document: the tag, the link, and «Здати завдання» — asked first, then «На перевірці»", async () => {
    homework.submitHomework.mockResolvedValue({ success: true });
    render(<PlanView plans={planWith(hwView({ state: "work", documentId: "doc-1", canSubmit: true }))} />);
    const box = await openTopic();
    expect(within(box).getByText("Є робота")).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Відкрити документ" })).toBeInTheDocument();
    expect(within(box).getByRole("link", { name: /На всю сторінку/ })).toHaveAttribute("href", "/dashboard/documents/doc-1");
    await userEvent.click(within(box).getByRole("button", { name: "Здати завдання" }));
    expect(homework.submitHomework).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Здати завдання" }));
    expect(homework.submitHomework).toHaveBeenCalledWith("hw");
    expect(await within(box).findByText("На перевірці")).toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: "Здати завдання" })).not.toBeInTheDocument();
  });

  it("a refused hand-in changes nothing and says why", async () => {
    homework.submitHomework.mockResolvedValue({ success: false, message: "Завдання вже на перевірці." });
    render(<PlanView plans={planWith(hwView({ state: "work", documentId: "doc-1", canSubmit: true }))} />);
    const box = await openTopic();
    await userEvent.click(within(box).getByRole("button", { name: "Здати завдання" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Здати завдання" }));
    await vi.waitFor(() => expect(toasts.toastError).toHaveBeenCalledWith("Завдання вже на перевірці."));
    expect(within(box).getByText("Є робота")).toBeInTheDocument();
  });

  it("D147: no mentor on the document — no «Здати завдання», a hint instead", async () => {
    render(<PlanView plans={planWith(hwView({ state: "work", documentId: "doc-1", hasMentor: false, canSubmit: false }))} />);
    const box = await openTopic();
    expect(within(box).queryByRole("button", { name: "Здати завдання" })).not.toBeInTheDocument();
    expect(within(box).getByText(/Ментора ще не призначено/)).toBeInTheDocument();
  });

  it("no homework part (the «Документи» switch off) — nothing new under the homework", async () => {
    render(<PlanView plans={planWith(undefined)} />);
    const box = await openTopic();
    expect(within(box).queryByRole("button", { name: "Додати документ" })).not.toBeInTheDocument();
    expect(within(box).queryByRole("link", { name: /Відкрити документ/ })).not.toBeInTheDocument();
  });
});

describe("a homework in a student's plan, for the mentor and the admin", () => {
  it("the mentor: «Прийнято» asks first, then the tag and both tasks are ticked; «змінено після здачі» shown", async () => {
    homework.reviewHomework.mockResolvedValue({ success: true });
    render(
      <PlanView
        writer={mentorWriter()}
        plans={planWith(hwView({ state: "submitted", documentId: "doc-1", canReview: true, changedAfterSubmit: true, submittedAt: new Date("2026-12-03T10:00:00Z") }))}
      />,
    );
    const box = await openTopic();
    expect(within(box).getByText("На перевірці")).toBeInTheDocument();
    expect(within(box).getByText("змінено після здачі")).toBeInTheDocument();
    expect(within(box).getByText(/^здано /)).toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: "Здати завдання" })).not.toBeInTheDocument();
    await userEvent.click(within(box).getByRole("button", { name: "Прийнято" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Прийнято" }));
    expect(homework.reviewHomework).toHaveBeenCalledWith("entry", 1001, "hw", "accepted");
    expect(await within(box).findByText("2/2")).toBeInTheDocument();
    expect(within(box).getAllByRole("checkbox").filter((c) => (c as HTMLInputElement).checked)).toHaveLength(2);
  });

  it("the mentor: «На доопрацювання» sends it back; the tasks stay unticked", async () => {
    homework.reviewHomework.mockResolvedValue({ success: true });
    render(<PlanView writer={mentorWriter()} plans={planWith(hwView({ state: "submitted", documentId: "doc-1", canReview: true }))} />);
    const box = await openTopic();
    await userEvent.click(within(box).getByRole("button", { name: "На доопрацювання" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "На доопрацювання" }));
    expect(homework.reviewHomework).toHaveBeenCalledWith("entry", 1001, "hw", "returned");
    expect(await within(box).findByText("На доопрацювання", { selector: "div,span" })).toBeInTheDocument();
    expect(within(box).getByText("0/2")).toBeInTheDocument();
  });

  it("D148: the admin sees the tag only — no document, no buttons", async () => {
    render(<PlanView writer={adminWriter()} plans={planWith(hwView({ state: "submitted", documentId: null, canReview: false }))} />);
    const box = await openTopic();
    expect(within(box).getByText("На перевірці")).toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: "Відкрити документ" })).not.toBeInTheDocument();
    expect(within(box).getByText("документ бачать студент і його ментор")).toBeInTheDocument();
    for (const name of ["Прийнято", "На доопрацювання", "Здати завдання", "Додати документ"]) {
      expect(within(box).queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });
});
