// Requirement — owner 2026-12-03, D149: «реалізуй відкривання документу відразу в
// поточному вікні і можливіть згортати відображення і розгортати» → «Під ДЗ прямо в
// плані»:
//   · «Відкрити документ» opens the editor right under the homework, without
//     leaving the plan — for the student and for the mentor, each with their role;
//     «Згорнути» hides it again;
//   · one document open at a time: opening another closes the first;
//   · «Додати документ» starts the document and opens it in place (no other page);
//   · no «На всю сторінку» under the homework (owner, after looking at it: «прибери На всю сторінку»);
//   · the admin and the QA moderator have nothing to open (D148);
//   · a refusal says why and opens nothing.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

const plans = vi.hoisted(() => ({ setPlanItemDone: vi.fn(), setPlanItemNote: vi.fn(), setPlanSectionDone: vi.fn() }));
const homework = vi.hoisted(() => ({
  startHomeworkDocument: vi.fn(),
  submitHomework: vi.fn(),
  reviewHomework: vi.fn(),
  openHomeworkDocument: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
const toasts = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/actions/plan.actions", () => plans);
vi.mock("@/actions/plan-homework.actions", () => homework);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/toast", () => toasts);
// The real editor opens a stream to the server; here — what it was given.
vi.mock("@/components/documents/DocumentEditor", () => ({
  default: (p: { id: string; role: string; userName: string; embedded?: boolean }) => (
    <div data-testid="editor" data-id={p.id} data-role={p.role} data-user={p.userName} data-embedded={String(!!p.embedded)} />
  ),
}));

import PlanView, { type PlanWriter } from "@/components/plans/PlanView";
import type { HomeworkView, PlanItemView } from "@/skillklan/plans/tree";

const node = (id: string, kind: PlanItemView["kind"], children: PlanItemView[] = [], extra: Partial<PlanItemView> = {}): PlanItemView => ({
  id, kind, title: `T-${id}`, materialUrl: null, done: false, note: null, children, ...extra,
});
const hwView = (over: Partial<HomeworkView> = {}): HomeworkView => ({
  state: "work", documentId: null, submittedAt: null, changedAfterSubmit: false, hasMentor: true, canSubmit: true, canReview: false, ...over,
});
const homeworkNode = (id: string, hw: HomeworkView) => node(id, "homework", [node(`${id}-k`, "homework_task")], { homework: hw });
const planOf = (...homeworks: PlanItemView[]) => [
  { id: "p", track: "manual", title: "QA", modules: [node("m", "module", [node("t", "topic", homeworks)])] },
];
const inline = (id: string, role: "student" | "mentor") => ({
  success: true,
  data: { id, title: `ДЗ ${id}`, userName: role === "student" ? "Анна" : "Ментор", role, studentName: role === "mentor" ? "Анна" : null },
});
const mentorWriter = (): PlanWriter => ({
  done: vi.fn(), note: vi.fn(), section: vi.fn(),
  homework: { review: vi.fn(), open: homework.openHomeworkDocument },
});

async function openTopic() {
  await userEvent.click(screen.getByText("T-t"));
}
const box = (id: string) => screen.getByText(`T-${id}`).closest("div.rounded-md") as HTMLElement;

beforeEach(() => {
  setTestLocale("uk");
  for (const f of [...Object.values(homework), router.push, toasts.toastError]) (f as ReturnType<typeof vi.fn>).mockReset();
});

describe("D149 — the document opens right under the homework", () => {
  it("the student: «Відкрити документ» shows her editor in place; «Згорнути» hides it", async () => {
    homework.openHomeworkDocument.mockResolvedValue(inline("doc-1", "student"));
    render(<PlanView plans={planOf(homeworkNode("hw", hwView({ documentId: "doc-1" })))} />);
    await openTopic();
    expect(screen.queryByTestId("editor")).not.toBeInTheDocument();
    await userEvent.click(within(box("hw")).getByRole("button", { name: "Відкрити документ" }));
    const editor = await within(box("hw")).findByTestId("editor");
    expect(homework.openHomeworkDocument).toHaveBeenCalledWith("doc-1");
    expect(editor.dataset).toMatchObject({ id: "doc-1", role: "student", user: "Анна", embedded: "true" });
    expect(router.push).not.toHaveBeenCalled();
    await userEvent.click(within(box("hw")).getByRole("button", { name: "Згорнути" }));
    expect(screen.queryByTestId("editor")).not.toBeInTheDocument();
    expect(within(box("hw")).getByRole("button", { name: "Відкрити документ" })).toBeInTheDocument();
  });

  it("one at a time: opening another homework's document closes the first", async () => {
    homework.openHomeworkDocument.mockImplementation(async (id: string) => inline(id, "student"));
    render(
      <PlanView plans={planOf(homeworkNode("a", hwView({ documentId: "doc-a" })), homeworkNode("b", hwView({ documentId: "doc-b" })))} />,
    );
    await openTopic();
    await userEvent.click(within(box("a")).getByRole("button", { name: "Відкрити документ" }));
    await within(box("a")).findByTestId("editor");
    await userEvent.click(within(box("b")).getByRole("button", { name: "Відкрити документ" }));
    await within(box("b")).findByTestId("editor");
    expect(screen.getAllByTestId("editor").map((e) => e.dataset.id)).toEqual(["doc-b"]);
  });

  it("«Додати документ» starts it and opens it in place, with its tag — no other page", async () => {
    homework.startHomeworkDocument.mockResolvedValue({
      success: true,
      data: { id: "doc-new", homework: hwView({ documentId: "doc-new" }) },
    });
    homework.openHomeworkDocument.mockResolvedValue(inline("doc-new", "student"));
    render(<PlanView plans={planOf(homeworkNode("hw", hwView({ state: "none", canSubmit: false })))} />);
    await openTopic();
    await userEvent.click(within(box("hw")).getByRole("button", { name: "Додати документ" }));
    const editor = await within(box("hw")).findByTestId("editor");
    expect(editor.dataset.id).toBe("doc-new");
    expect(within(box("hw")).getByText("Є робота")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("no «На всю сторінку»: nothing under the homework leads to another page (paired: «Відкрити документ» is there)", async () => {
    render(<PlanView plans={planOf(homeworkNode("hw", hwView({ documentId: "doc-1" })))} />);
    await openTopic();
    expect(within(box("hw")).getByRole("button", { name: "Відкрити документ" })).toBeInTheDocument();
    expect(within(box("hw")).queryByText(/На всю сторінку/)).not.toBeInTheDocument();
    expect(within(box("hw")).queryAllByRole("link").map((a) => a.getAttribute("href"))).not.toContain("/dashboard/documents/doc-1");
  });

  it("the mentor opens it in place too, as the mentor", async () => {
    homework.openHomeworkDocument.mockResolvedValue(inline("doc-1", "mentor"));
    render(<PlanView writer={mentorWriter()} plans={planOf(homeworkNode("hw", hwView({ state: "submitted", documentId: "doc-1", canReview: true, canSubmit: false })))} />);
    await openTopic();
    await userEvent.click(within(box("hw")).getByRole("button", { name: "Відкрити документ" }));
    expect((await within(box("hw")).findByTestId("editor")).dataset).toMatchObject({ role: "mentor", user: "Ментор" });
  });

  it("D148: the admin has nothing to open", async () => {
    render(<PlanView writer={mentorWriter()} plans={planOf(homeworkNode("hw", hwView({ state: "submitted", documentId: null, canSubmit: false })))} />);
    await openTopic();
    expect(within(box("hw")).queryByRole("button", { name: "Відкрити документ" })).not.toBeInTheDocument();
    expect(within(box("hw")).queryByRole("link", { name: /На всю сторінку/ })).not.toBeInTheDocument();
  });

  it("a refusal says why and opens nothing", async () => {
    homework.openHomeworkDocument.mockResolvedValue({ success: false, message: "Такого пункту у вашому плані немає." });
    render(<PlanView plans={planOf(homeworkNode("hw", hwView({ documentId: "doc-1" })))} />);
    await openTopic();
    await userEvent.click(within(box("hw")).getByRole("button", { name: "Відкрити документ" }));
    await vi.waitFor(() => expect(toasts.toastError).toHaveBeenCalledWith("Такого пункту у вашому плані немає."));
    expect(screen.queryByTestId("editor")).not.toBeInTheDocument();
    expect(within(box("hw")).getByRole("button", { name: "Відкрити документ" })).toBeInTheDocument();
  });
});
