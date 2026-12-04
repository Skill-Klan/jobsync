// Requirement — owner 2026-12-02/03, comments on a shared document (D134–D136,
// D140), as the panel shows them:
//   · D136 — «Виправлено» is offered to the mentor only; a resolved thread
//     leaves the open list and stays behind «Закриті», where only the mentor
//     may open it again («Повернути»);
//   · D140 (replaces D137) — no «Видалити» for the mentor or the student, not
//     even under their own comments and replies;
//   · the panel does not say "no comments yet" when there are closed ones: the
//     person would think the mentor's remarks are gone (found in the live run,
//     2026-12-03).
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

vi.mock("@/actions/document-comment.actions", () => ({
  replyToComment: vi.fn(),
  setCommentResolved: vi.fn(),
}));

import CommentsPanel from "@/components/documents/CommentsPanel";
import type { ThreadView } from "@/skillklan/documents/comments";

const at = new Date("2026-12-03T09:53:00Z");
const thread = (over: Partial<ThreadView> = {}): ThreadView => ({
  id: "11111111-1111-4111-8111-111111111111",
  authorName: "Test Student",
  body: "Не зрозумів, що тут писати",
  deleted: false,
  mine: true,
  createdAt: at,
  // a text's thread is about no element (D163)
  elementId: null,
  quote: "Ментор: додай розділ",
  resolved: false,
  replies: [{ id: "r1", authorName: "Test Mentor", body: "Опиши, хто користувач", deleted: false, mine: false, createdAt: at }],
  ...over,
});

function show(threads: ThreadView[], canResolve: boolean) {
  return render(
    <CommentsPanel
      documentId="doc"
      canResolve={canResolve}
      threads={threads}
      activeId={null}
      onSelect={() => {}}
      onChanged={() => {}}
      draft={null}
      onSubmitDraft={async () => true}
      onCancelDraft={() => {}}
    />,
  );
}

beforeEach(() => setTestLocale("uk"));

describe("the comments panel", () => {
  it("D136: «Виправлено» for the mentor (paired: not for the student)", () => {
    const mentor = show([thread({ mine: false })], true);
    expect(screen.getByRole("button", { name: /Виправлено/ })).toBeInTheDocument();
    mentor.unmount();
    show([thread()], false);
    expect(screen.queryByRole("button", { name: /Виправлено/ })).not.toBeInTheDocument();
  });

  it("D140: no «Видалити» for the student or the mentor, even under their own comment and reply", () => {
    const t = thread();
    const ownAll = { ...t, replies: [{ ...t.replies[0], mine: true }] };
    const student = show([ownAll], false);
    expect(screen.queryAllByRole("button", { name: /Видалити/ })).toHaveLength(0);
    // paired: the thread is there and answerable — not an empty render
    expect(screen.getByText("Не зрозумів, що тут писати")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Відповісти" })).toBeInTheDocument();
    student.unmount();
    show([ownAll], true);
    expect(screen.queryAllByRole("button", { name: /Видалити/ })).toHaveLength(0);
    expect(screen.getByRole("button", { name: /Виправлено/ })).toBeInTheDocument();
  });

  it("D136: a resolved thread is behind «Закриті»; only the mentor gets «Повернути»", async () => {
    const user = userEvent.setup();
    const student = show([thread({ resolved: true })], false);
    expect(screen.queryByText("Не зрозумів, що тут писати")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Закриті (1)" }));
    expect(screen.getByText("Не зрозумів, що тут писати")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Повернути/ })).not.toBeInTheDocument();
    student.unmount();
    show([thread({ resolved: true, mine: false })], true);
    await user.click(screen.getByRole("button", { name: "Закриті (1)" }));
    expect(screen.getByRole("button", { name: /Повернути/ })).toBeInTheDocument();
  });

  it("all threads closed — it does not say there are no comments (paired: none at all — it does)", () => {
    const closed = show([thread({ resolved: true })], false);
    expect(screen.queryByText(/Коментарів поки немає/)).not.toBeInTheDocument();
    expect(screen.getByText("Відкритих коментарів немає.")).toBeInTheDocument();
    closed.unmount();
    show([], false);
    expect(screen.getByText(/Коментарів поки немає/)).toBeInTheDocument();
  });
});
