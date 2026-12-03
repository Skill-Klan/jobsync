// Requirement — D89–D93, D95, D98 (docs/contracts/study-plans-mentors.md):
//   · the admin and the QA moderator pick a mentor or «Без ментора»; a mentor
//     also has «Мої студенти»; a student has none of it (the page decides);
//   · a mentor, then a student, then the student's plan — the viewer may tick
//     points and write notes there like the student (product decision
//     2026-11-18, replaces D92 view-only); each write names the chosen entry
//     and that student;
//   · a list that could not be loaded says so and shows no student, and is
//     not the same as «no students»;
//   · a student who never signed in: no plan, said so; a student with no name
//     is shown by number;
//   · the page: a student sees their own plan only; the admin / QA moderator /
//     a mentor get the mentor screen; the switch off → 404;
//   · D150–D151 (owner 2026-12-03): a mentor's own students are asked for at once,
//     the first student's plan opens by itself, and another student is picked in
//     the bar above the plan (mentorStudentBarUi.spec.tsx has the bar itself).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const flags = vi.hoisted(() => ({ plans: true }));
const admin = vi.hoisted(() => ({ value: false }));
const lookup = vi.hoisted(() => ({ viewer: 42 as number | null, value: { canPick: false, mentors: [] as unknown, me: null as unknown } }));

vi.mock("@/skillklan/featureFlags", () => ({ getFeatureFlags: vi.fn(async () => ({ plans: flags.plans })) }));
vi.mock("@/skillklan/cabinetAdmin", () => ({ isAdminSession: vi.fn(async () => admin.value) }));
vi.mock("@/skillklan/mentorPlans", () => ({
  viewerCabinetId: vi.fn(async () => lookup.viewer),
  loadMentorLookup: vi.fn(async (_v: number, canPick: boolean) => ({ ...lookup.value, canPick })),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/actions/plan.actions", () => ({
  getMyPlans: vi.fn(),
  getEntryStudents: vi.fn(),
  getStudentPlans: vi.fn(),
  setPlanItemDone: vi.fn(),
  setPlanItemNote: vi.fn(),
  setPlanSectionDone: vi.fn(),
  setStudentPlanItemDone: vi.fn(async () => ({ success: true })),
  setStudentPlanItemNote: vi.fn(async () => ({ success: true })),
  setStudentPlanSectionDone: vi.fn(async () => ({ success: true })),
}));

import PlanPage from "@/app/dashboard/plan/page";
import MentorPlans from "@/components/plans/MentorPlans";
import {
  getEntryStudents,
  getMyPlans,
  getStudentPlans,
  setPlanItemDone,
  setPlanItemNote,
  setStudentPlanItemDone,
  setStudentPlanItemNote,
  setStudentPlanSectionDone,
} from "@/actions/plan.actions";

const mentors = [
  { mentorId: 1004, name: "Олена Коваль", direction: "QA" },
  { mentorId: 1002, name: "Ігор Мельник", direction: "BA" },
];
const point = (id: string, title: string, done: boolean, note: string | null = null) => ({
  id, kind: "item", title, materialUrl: null, done, note, children: [],
});
const plan = {
  id: "p1", track: "java", title: "Java",
  modules: [{
    id: "m1", kind: "module", title: "Модуль 1. Основи", materialUrl: null, done: false, note: null,
    children: [{ id: "t1", kind: "topic", title: "Тема 1", materialUrl: null, done: false, note: null,
      children: [point("i1", "Зробити перше", true, "Нотатка студента"), point("i2", "Зробити друге", false)] }],
  }],
};

// jsdom lacks scrollIntoView, which cmdk calls when it highlights an item
window.HTMLElement.prototype.scrollIntoView = vi.fn();

// Picks a student in the bar above the plan (D150).
async function pickStudent(u: ReturnType<typeof userEvent.setup>, name: string) {
  await u.click(screen.getByRole("combobox", { name: "Student" }));
  const option = (await screen.findAllByRole("option")).find((o) => o.textContent?.startsWith(name));
  await u.click(option!);
}

beforeEach(() => {
  vi.clearAllMocks();
  flags.plans = true;
  admin.value = false;
  lookup.viewer = 42;
  lookup.value = { canPick: false, mentors: [], me: null };
  vi.mocked(getMyPlans).mockResolvedValue({ success: true, data: [] });
  vi.mocked(getEntryStudents).mockResolvedValue({ success: true, data: { students: [{ userId: 1001, name: "Марія Бондар", pending: 0 }, { userId: 1002, name: "", pending: 0 }] } });
  vi.mocked(getStudentPlans).mockResolvedValue({ success: true, data: { name: "Марія Бондар", hasAccount: true, applications: null, plans: [plan] as never } });
});

describe("the screen", () => {
  it("the admin / QA moderator: every mentor the backend gave, and «Without a mentor»; nothing is read until one is picked", () => {
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    expect(screen.getByRole("button", { name: "Олена Коваль · QA" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ігор Мельник · BA" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Without a mentor" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "My students" })).not.toBeInTheDocument();
    expect(getEntryStudents).not.toHaveBeenCalled();
  });

  it("a mentor who cannot pick: their own students at once (D151), no mentor to pick and no button to press", async () => {
    render(<MentorPlans mentors={[]} me={{ mentorId: 1004, name: "Test Mentor", direction: "QA" }} canPick={false} />);
    await waitFor(() => expect(getEntryStudents).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }));
    expect(screen.queryByRole("button", { name: "My students" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Without a mentor" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pick a mentor or/)).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Plan of Марія Бондар" })).toBeInTheDocument();
  });

  it("an admin who mentors: «My students» once, not twice in the list", () => {
    render(<MentorPlans mentors={mentors} me={{ mentorId: 1002, name: "Ігор Мельник", direction: "BA" }} canPick />);
    expect(screen.getByRole("button", { name: "My students" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ігор Мельник · BA" })).not.toBeInTheDocument();
  });

  it("a list of mentors that could not be loaded says so (and is not «no mentors»)", () => {
    const { unmount } = render(<MentorPlans mentors={null} me={null} canPick />);
    expect(screen.getByRole("alert")).toHaveTextContent(/mentors could not be loaded/i);
    expect(screen.queryByText(/no mentors to show/i)).not.toBeInTheDocument();
    unmount();
    render(<MentorPlans mentors={[]} me={null} canPick />);
    expect(screen.getByText(/no mentors to show/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a mentor → their students; a student with no name is shown by number", async () => {
    const u = userEvent.setup();
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    await u.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    expect(getEntryStudents).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 });
    await screen.findByRole("heading", { name: "Plan of Марія Бондар" });
    await u.click(screen.getByRole("combobox", { name: "Student" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Марія Бондар", "No name (no. 1002)"]);
  });

  it("«Without a mentor» asks for that list; «My students» asks for the viewer's own mentor id", async () => {
    render(<MentorPlans mentors={mentors} me={{ mentorId: 1010, name: "Я", direction: "QA" }} canPick />);
    await userEvent.click(screen.getByRole("button", { name: "Without a mentor" }));
    expect(getEntryStudents).toHaveBeenLastCalledWith({ kind: "none" });
    await userEvent.click(screen.getByRole("button", { name: "My students" }));
    expect(getEntryStudents).toHaveBeenLastCalledWith({ kind: "mentor", mentorId: 1010 });
  });

  it("a list that could not be loaded: the notice, no students; an empty list: «no students»", async () => {
    vi.mocked(getEntryStudents).mockResolvedValueOnce({ success: false, message: "The list could not be loaded. Try again later." });
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    await userEvent.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
    expect(screen.queryByText("No students in this list.")).not.toBeInTheDocument();

    vi.mocked(getEntryStudents).mockResolvedValueOnce({ success: true, data: { students: [] } });
    await userEvent.click(screen.getByRole("button", { name: "Ігор Мельник · BA" }));
    expect(await screen.findByText(/has no students/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a student's plan can be worked in: a tick and a note go to THAT student, never to the viewer's own plan", async () => {
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    // D151: the first student's plan opens by itself
    await waitFor(() => expect(getStudentPlans).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }, 1001));

    expect(await screen.findByRole("heading", { name: "Plan of Марія Бондар" })).toBeInTheDocument();
    await u.click(await screen.findByText("Тема 1"));
    // the points' own boxes; the topic's heading has one more (SKD-73, below)
    const boxes = (await screen.findAllByRole("checkbox")).filter((b) => /^Mark as done:/.test(b.getAttribute("aria-label") ?? ""));
    expect(boxes).toHaveLength(2);
    for (const box of boxes) expect(box).toBeEnabled();
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(screen.getByText("Нотатка студента")).toBeInTheDocument();

    await u.click(boxes[1]);
    const itemId = vi.mocked(setStudentPlanItemDone).mock.calls[0][2];
    expect(setStudentPlanItemDone).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }, 1001, itemId, true);
    expect(boxes[1]).toBeChecked();

    await u.click(screen.getAllByRole("button", { name: /note/i })[1]);
    await u.type(screen.getByRole("textbox"), "Перевірено");
    await u.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(setStudentPlanItemNote).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }, 1001, expect.any(String), "Перевірено"),
    );
    expect(setPlanItemDone).not.toHaveBeenCalled();
    expect(setPlanItemNote).not.toHaveBeenCalled();

    // SKD-73: the topic's own checkbox writes to the same student, for the whole topic
    await u.click(screen.getByRole("checkbox", { name: "Mark all as done: Тема 1" }));
    await u.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(setStudentPlanSectionDone).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }, 1001, expect.any(String), expect.any(Boolean)));
  });

  it("a student who never signed in, a student with no plan, a plan that cannot be opened — each said, none an empty page", async () => {
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    const u = userEvent.setup();
    // the first student opens by itself (D151)
    vi.mocked(getStudentPlans).mockResolvedValueOnce({ success: true, data: { name: "Марія", hasAccount: false, applications: null, plans: [] } });
    await u.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    expect(await screen.findByText(/has not signed in/i)).toBeInTheDocument();

    vi.mocked(getStudentPlans).mockResolvedValueOnce({ success: true, data: { name: "Марія", hasAccount: true, applications: null, plans: [] } });
    await pickStudent(u, "No name (no. 1002)");
    expect(await screen.findByText(/no plan yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/has not signed in/i)).not.toBeInTheDocument();

    vi.mocked(getStudentPlans).mockResolvedValueOnce({ success: false, message: "This student's plan is not available." });
    await pickStudent(u, "Марія Бондар");
    expect(await screen.findByRole("alert")).toHaveTextContent("not available");
  });

  // SKD-62 (owner, 2026-11-25): next to the student's plan, how many jobs they
  // applied for — today, in the last 7 days, in the last 30; counts only.
  it("a student's applications are shown above the plan: today, 7 days, 30 days", async () => {
    vi.mocked(getStudentPlans).mockResolvedValueOnce({
      success: true,
      data: { name: "Марія Бондар", hasAccount: true, applications: { today: 2, last7: 9, last30: 31 }, plans: [plan] as never },
    });
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    const group = (await screen.findByText("Today")).closest("dl")!;
    expect(group).toHaveAccessibleName("Applications");
    // the box says what it is and what it counts — visible, not only for a screen reader
    expect(screen.getByRole("heading", { name: "Applications" })).toBeVisible();
    expect(screen.getByText("How many jobs the student applied for, over time")).toBeVisible();
    expect(within(group).getByText("Today").previousSibling).toHaveTextContent("2");
    expect(within(group).getByText("Last 7 days").previousSibling).toHaveTextContent("9");
    expect(within(group).getByText("Last 30 days").previousSibling).toHaveTextContent("31");
  });

  it("a student with no account has no applications box (and zero is shown as 0, not hidden)", async () => {
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    const u = userEvent.setup();
    vi.mocked(getStudentPlans).mockResolvedValueOnce({ success: true, data: { name: "Марія", hasAccount: false, applications: null, plans: [] } });
    await u.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    expect(await screen.findByText(/has not signed in/i)).toBeInTheDocument();
    expect(screen.queryByText("Last 7 days")).not.toBeInTheDocument();

    vi.mocked(getStudentPlans).mockResolvedValueOnce({
      success: true,
      data: { name: "Марія", hasAccount: true, applications: { today: 0, last7: 0, last30: 0 }, plans: [] },
    });
    await pickStudent(u, "No name (no. 1002)");
    expect(await screen.findByText("Last 7 days")).toBeInTheDocument();
    expect(screen.getByText("Last 7 days").previousSibling).toHaveTextContent("0");
  });

  it("switching to another student does not keep the first one's plan on screen", async () => {
    render(<MentorPlans mentors={mentors} me={null} canPick />);
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Олена Коваль · QA" }));
    await screen.findByRole("heading", { name: "Plan of Марія Бондар" });
    let release: (v: never) => void = () => {};
    vi.mocked(getStudentPlans).mockReturnValueOnce(new Promise((r) => (release = r as never)));
    await pickStudent(u, "No name (no. 1002)");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Plan of Марія Бондар" })).not.toBeInTheDocument());
    release({ success: true, data: { name: "", hasAccount: true, plans: [] } } as never);
  });
});

describe("the page", () => {
  it("a student: their own plan, no mentor screen", async () => {
    lookup.value = { canPick: false, mentors: [], me: null };
    vi.mocked(getMyPlans).mockResolvedValue({ success: true, data: [plan] as never });
    render(await PlanPage());
    expect(screen.getByRole("heading", { name: "Study plan" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Without a mentor" })).not.toBeInTheDocument();
  });

  it("the admin / QA moderator: the mentor screen with the backend's mentors", async () => {
    admin.value = true;
    lookup.value = { canPick: true, mentors, me: null };
    render(await PlanPage());
    expect(screen.getByRole("heading", { name: "Students' plans" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Олена Коваль · QA" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Without a mentor" })).toBeInTheDocument();
  });

  it("a mentor who is not an admin: their own students at once (D151), and their own plan under it when they have one", async () => {
    lookup.value = { canPick: false, mentors: [], me: { mentorId: 1004, name: "Test Mentor", direction: "QA" } };
    vi.mocked(getMyPlans).mockResolvedValue({ success: true, data: [plan] as never });
    render(await PlanPage());
    await waitFor(() => expect(getEntryStudents).toHaveBeenCalledWith({ kind: "mentor", mentorId: 1004 }));
    expect(screen.queryByRole("button", { name: "Without a mentor" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My own plan" })).toBeInTheDocument();
  });

  it("an account with no cabinet id (dev password) gets the plain page, and nobody asked the backend", async () => {
    admin.value = true;
    lookup.viewer = null;
    render(await PlanPage());
    expect(screen.queryByRole("heading", { name: "Students' plans" })).not.toBeInTheDocument();
    expect(screen.getByText(/has not given you a study plan/i)).toBeInTheDocument();
  });

  it("the switch off → 404, whoever asks", async () => {
    flags.plans = false;
    admin.value = true;
    await expect(PlanPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
