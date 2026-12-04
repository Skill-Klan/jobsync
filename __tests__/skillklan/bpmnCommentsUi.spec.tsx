// Requirement — owner 2026-12-04, D163–D166, in Ukrainian:
//   · D163: whoever has the schema open picks an element and starts a thread on
//     it — «Коментар до елемента» shows once an element is picked (before that, a
//     hint says how); the thread is that element's, with its name for context;
//   · D164: the comments are on the right of the schema; «Сховати коментарі» gives
//     the schema the whole width, «Показати коментарі (N)» brings them back, N —
//     the open threads; the element badges stay;
//   · D165: a thread whose element is no longer in the schema says «Елемент видалено
//     зі схеми»; one whose element is there does not;
//   · the badges: how many open threads each element has (resolved ones — none).
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

const actions = vi.hoisted(() => ({ start: vi.fn(), reply: vi.fn(), resolve: vi.fn() }));
vi.mock("@/actions/document-comment.actions", () => ({
  startCommentThread: actions.start,
  replyToComment: actions.reply,
  setCommentResolved: actions.resolve,
  listDocumentComments: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

import SchemaComments, { openCountsByElement } from "@/components/documents/SchemaComments";
import type { ThreadView } from "@/skillklan/documents/comments";

const when = new Date("2026-12-04T10:00:00Z");
const thread = (id: string, elementId: string, over: Partial<ThreadView> = {}): ThreadView => ({
  id,
  authorName: "Ментор",
  body: `Коментар ${id}`,
  deleted: false,
  mine: false,
  createdAt: when,
  quote: `Елемент ${elementId}`,
  elementId,
  resolved: false,
  replies: [],
  ...over,
});

function setup(over: Partial<Parameters<typeof SchemaComments>[0]> = {}) {
  const onChanged = vi.fn();
  render(
    <SchemaComments
      documentId="s1"
      canResolve
      threads={[]}
      selected={null}
      presentIds={new Set(["Task_1", "Gateway_1"])}
      activeId={null}
      onSelectThread={() => {}}
      onChanged={onChanged}
      {...over}
    >
      <div data-testid="canvas" />
    </SchemaComments>,
  );
  return { onChanged };
}

beforeEach(() => {
  setTestLocale("uk");
  actions.start.mockReset().mockResolvedValue({ success: true });
});

describe("D163 — a thread on the picked element", () => {
  it("nothing picked — a hint how, and no button (paired: picked — the button, below)", () => {
    setup();
    expect(screen.getByText("Натисніть на елемент схеми, а потім «Коментар до елемента».")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Коментар до елемента" })).not.toBeInTheDocument();
  });

  it("with an element picked: the composer quotes its name; sending starts the thread on that element", async () => {
    const u = userEvent.setup();
    const { onChanged } = setup({ selected: { id: "Gateway_1", name: "Чи є товар?" } });
    await u.click(screen.getByRole("button", { name: "Коментар до елемента" }));
    expect(screen.getByText("Чи є товар?")).toBeInTheDocument();
    await u.type(screen.getByRole("textbox"), "Тут два виходи, а підписано один");
    await u.click(screen.getByRole("button", { name: "Додати" }));
    expect(actions.start).toHaveBeenCalledWith("s1", expect.stringMatching(/^[0-9a-f-]{36}$/), "Тут два виходи, а підписано один", "Чи є товар?", "Gateway_1");
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("an element with no name is quoted by its id", async () => {
    const u = userEvent.setup();
    setup({ selected: { id: "Task_1", name: "" } });
    await u.click(screen.getByRole("button", { name: "Коментар до елемента" }));
    await u.type(screen.getByRole("textbox"), "Назвіть задачу");
    await u.click(screen.getByRole("button", { name: "Додати" }));
    expect(actions.start).toHaveBeenCalledWith("s1", expect.any(String), "Назвіть задачу", "Task_1", "Task_1");
  });
});

describe("D164 — on the right, and «Сховати коментарі»", () => {
  it("hides the panel, says how many open threads are behind «Показати», and shows it again; the schema stays", async () => {
    const u = userEvent.setup();
    setup({ threads: [thread("a", "Task_1"), thread("b", "Gateway_1"), thread("c", "Task_1", { resolved: true })] });
    expect(screen.getByRole("complementary", { name: "Коментарі" })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Сховати коментарі" }));
    expect(screen.queryByRole("complementary", { name: "Коментарі" })).not.toBeInTheDocument();
    expect(screen.getByTestId("canvas")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Показати коментарі (2)" }));
    expect(screen.getByRole("complementary", { name: "Коментарі" })).toBeInTheDocument();
  });
});

describe("D165 — the element was removed", () => {
  it("its thread says so; a thread whose element is there does not", () => {
    setup({ threads: [thread("a", "Task_1"), thread("b", "Task_gone")] });
    const panel = screen.getByRole("complementary", { name: "Коментарі" });
    const gone = within(panel).getByText("Коментар b").closest("[data-thread-id]") as HTMLElement;
    const there = within(panel).getByText("Коментар a").closest("[data-thread-id]") as HTMLElement;
    expect(gone).toHaveTextContent("Елемент видалено зі схеми");
    expect(there).not.toHaveTextContent("Елемент видалено зі схеми");
  });

  it("until the schema is drawn nothing is said to be removed", () => {
    setup({ threads: [thread("b", "Task_gone")], presentIds: null });
    expect(screen.queryByText("Елемент видалено зі схеми")).not.toBeInTheDocument();
  });
});

describe("the badges", () => {
  it("count the open threads per element; resolved ones are not counted", () => {
    const counts = openCountsByElement([thread("a", "Task_1"), thread("b", "Task_1"), thread("c", "Gateway_1", { resolved: true }), thread("d", "Event_1")]);
    expect(Object.fromEntries(counts)).toEqual({ Task_1: 2, Event_1: 1 });
  });
});
