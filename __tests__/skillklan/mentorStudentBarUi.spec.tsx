// Requirement — owner 2026-12-03:
//   · D151: a mentor coming to «Навчальні плани» gets «Мої студенти» at once, with
//     no click, and the plan of the first student on the list (the server puts
//     the one with most homeworks waiting first) is open;
//   · D150 «А: список + стрілки»: the students are not a column on the side — the
//     plan is full width; above it, a bar with the student's name that opens a
//     list with a search, ‹ › to the previous / next student, «N з M», and next to
//     each name how many homeworks wait for review («На перевірці: N», only when
//     there are any);
//   · the admin and the QA moderator still pick a mentor first; nothing is asked
//     before that (D89–D93); after the pick — the same bar, the first one open;
//   · an empty list says so and opens nothing; a list that could not be loaded
//     says so.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

vi.mock("@/actions/plan.actions", () => ({
  getEntryStudents: vi.fn(),
  getStudentPlans: vi.fn(),
  setPlanItemDone: vi.fn(),
  setPlanItemNote: vi.fn(),
  setPlanSectionDone: vi.fn(),
  setStudentPlanItemDone: vi.fn(),
  setStudentPlanItemNote: vi.fn(),
  setStudentPlanSectionDone: vi.fn(),
}));
vi.mock("@/actions/plan-homework.actions", () => ({
  openHomeworkDocument: vi.fn(),
  reviewHomework: vi.fn(),
  startHomeworkDocument: vi.fn(),
  submitHomework: vi.fn(),
}));

import MentorPlans from "@/components/plans/MentorPlans";
import { getEntryStudents, getStudentPlans } from "@/actions/plan.actions";

const ME = { mentorId: 1010, name: "Ментор", direction: "QA" };
const MINE = { kind: "mentor", mentorId: 1010 };
const students = [
  { userId: 2, name: "Богдан Лисенко", pending: 2 },
  { userId: 1, name: "Анна Коваль", pending: 0 },
  { userId: 3, name: "Віра Мельник", pending: 1 },
];
const planOf = (name: string) => ({
  success: true as const,
  data: { name, hasAccount: true, applications: null, plans: [{ id: `p-${name}`, track: "manual", title: "QA", modules: [] }] as never },
});

const bar = () => screen.getByRole("group", { name: "Студент" });
const picker = () => within(bar()).getByRole("combobox", { name: "Студент" });

// jsdom lacks scrollIntoView, which cmdk calls when it highlights an item
window.HTMLElement.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
  setTestLocale("uk");
  vi.mocked(getEntryStudents).mockReset().mockResolvedValue({ success: true, data: { students } });
  vi.mocked(getStudentPlans)
    .mockReset()
    .mockImplementation(async (_e, id) => planOf(students.find((s) => s.userId === id)!.name));
});

describe("D151 — a mentor sees the students and the first plan at once", () => {
  it("«Мої студенти» are asked for with no click, and the first one's plan is open", async () => {
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    await waitFor(() => expect(getEntryStudents).toHaveBeenCalledWith(MINE));
    expect(await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" })).toBeInTheDocument();
    expect(getStudentPlans).toHaveBeenCalledWith(MINE, 2);
    expect(getStudentPlans).toHaveBeenCalledTimes(1);
    // nothing to press first: no «Мої студенти» button, no «Натисніть…» hint
    expect(screen.queryByRole("button", { name: "Мої студенти" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Натисніть/)).not.toBeInTheDocument();
    // and the words above the plan do not ask to pick a mentor
    expect(screen.getByText(/^Плани ваших студентів\./)).toBeInTheDocument();
    expect(screen.queryByText(/Оберіть ментора/)).not.toBeInTheDocument();
  });

  it("an admin who mentors gets their own students at once too, and may still pick another mentor", async () => {
    render(<MentorPlans mentors={[{ mentorId: 1004, name: "Олена", direction: "QA" }]} me={ME} canPick />);
    await waitFor(() => expect(getEntryStudents).toHaveBeenCalledWith(MINE));
    expect(await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Олена · QA" })).toBeInTheDocument();
  });

  it("the admin / QA moderator who is not a mentor: nothing is asked until a mentor is picked; then the first plan opens", async () => {
    render(<MentorPlans mentors={[{ mentorId: 1004, name: "Олена", direction: "QA" }]} me={null} canPick />);
    expect(getEntryStudents).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Олена · QA" }));
    expect(getEntryStudents).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 });
    expect(await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" })).toBeInTheDocument();
    expect(getStudentPlans).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }, 2);
  });

  it("an empty list says so and opens no plan", async () => {
    vi.mocked(getEntryStudents).mockResolvedValue({ success: true, data: { students: [] } });
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    expect(await screen.findByText("У цьому списку немає студентів.")).toBeInTheDocument();
    expect(getStudentPlans).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Студент" })).not.toBeInTheDocument();
  });

  it("a list that could not be loaded says so, opens nothing, and is not «no students»", async () => {
    vi.mocked(getEntryStudents).mockResolvedValue({ success: false, message: "Не вдалося завантажити список. Спробуйте пізніше." });
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Не вдалося завантажити список");
    expect(screen.queryByText("У цьому списку немає студентів.")).not.toBeInTheDocument();
    expect(getStudentPlans).not.toHaveBeenCalled();
  });
});

describe("D150 — the bar above a full-width plan", () => {
  it("the students are not laid out beside the plan: the list shows only when the name is opened", async () => {
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" });
    expect(screen.queryByText("Анна Коваль")).not.toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(picker()).toHaveTextContent("Богдан Лисенко");
  });

  it("the name opens the list in the server's order, each with what waits for review; picking one opens their plan", async () => {
    const u = userEvent.setup();
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" });
    await u.click(picker());
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "Богдан ЛисенкоНа перевірці: 2",
      "Анна Коваль",
      "Віра МельникНа перевірці: 1",
    ]);
    await u.click(screen.getByRole("option", { name: /Віра Мельник/ }));
    expect(await screen.findByRole("heading", { name: "План студента: Віра Мельник" })).toBeInTheDocument();
    expect(getStudentPlans).toHaveBeenLastCalledWith(MINE, 3);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("the search narrows the list by name", async () => {
    const u = userEvent.setup();
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" });
    await u.click(picker());
    await u.type(screen.getByPlaceholderText("Пошук студента"), "анна");
    await waitFor(() => expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Анна Коваль"]));
    await u.clear(screen.getByPlaceholderText("Пошук студента"));
    await u.type(screen.getByPlaceholderText("Пошук студента"), "Ярема");
    expect(await screen.findByText("Нікого не знайдено")).toBeInTheDocument();
  });

  it("‹ › go to the previous / next student on the list, «N з M» says where you are", async () => {
    const u = userEvent.setup();
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" });
    const prev = within(bar()).getByRole("button", { name: "Попередній студент" });
    const next = within(bar()).getByRole("button", { name: "Наступний студент" });
    expect(within(bar()).getByText("1 з 3")).toBeInTheDocument();
    expect(prev).toBeDisabled();

    await u.click(next);
    expect(await screen.findByRole("heading", { name: "План студента: Анна Коваль" })).toBeInTheDocument();
    expect(getStudentPlans).toHaveBeenLastCalledWith(MINE, 1);
    expect(within(bar()).getByText("2 з 3")).toBeInTheDocument();

    await u.click(next);
    expect(await screen.findByRole("heading", { name: "План студента: Віра Мельник" })).toBeInTheDocument();
    expect(within(bar()).getByText("3 з 3")).toBeInTheDocument();
    expect(next).toBeDisabled();

    await u.click(prev);
    expect(await screen.findByRole("heading", { name: "План студента: Анна Коваль" })).toBeInTheDocument();
    expect(getStudentPlans).toHaveBeenLastCalledWith(MINE, 1);
  });

  it("the bar says how many of the current student's homeworks wait; nothing when none", async () => {
    const u = userEvent.setup();
    render(<MentorPlans mentors={[]} me={ME} canPick={false} />);
    await screen.findByRole("heading", { name: "План студента: Богдан Лисенко" });
    expect(bar()).toHaveTextContent("На перевірці: 2");
    await u.click(within(bar()).getByRole("button", { name: "Наступний студент" }));
    await screen.findByRole("heading", { name: "План студента: Анна Коваль" });
    expect(bar()).not.toHaveTextContent("На перевірці");
  });
});
