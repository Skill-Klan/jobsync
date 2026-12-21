import { act, fireEvent, render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/myjobs/shared",
}));

import SharedBankFilters from "@/components/myjobs/SharedBankFilters";

const person = { param: "name" as const, value: "", options: [{ value: "Maria", label: "Maria" }] };
const lastAddress = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");
const setAddress = (search: string) => window.history.replaceState(null, "", `/dashboard/myjobs/shared${search}`);

beforeEach(() => {
  vi.useFakeTimers();
  window.HTMLElement.prototype.scrollIntoView ??= vi.fn();
  nav.replace.mockReset();
  setAddress("");
});
afterEach(() => vi.useRealTimers());

// Requirement (D209): filters apply at once, without an «Apply» button, and
// live in the address. The search waits for a pause in typing.
test("the search lands in the address after a pause, from the first page", () => {
  setAddress("?stage=interview&page=3");
  render(<SharedBankFilters query="" period="all" person={person} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  Privat " } });
  expect(nav.replace).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(300));
  expect(lastAddress()).toBe("/dashboard/myjobs/shared?stage=interview&q=Privat");
});

// Code review: the page answers with the search trimmed, and perhaps while
// the person is still typing — that answer must not eat their text.
test("the page's answer does not overwrite what is being typed", () => {
  const { rerender } = render(<SharedBankFilters query="" period="all" person={person} />);
  const box = screen.getByRole("searchbox");
  fireEvent.change(box, { target: { value: "Privat " } });
  act(() => vi.advanceTimersByTime(300));
  fireEvent.change(box, { target: { value: "Privat B" } });
  rerender(<SharedBankFilters query="Privat" period="all" person={person} />);
  expect(box).toHaveValue("Privat B");
  // «Reset filters» changes the search from outside — the field follows.
  rerender(<SharedBankFilters query="" period="all" person={person} />);
  expect(box).toHaveValue("");
});

// Code review: a stage or period picked while the search waits stays.
test("a period picked during typing survives the search", () => {
  render(<SharedBankFilters query="" period="all" person={person} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "QA" } });
  setAddress("?period=week");
  act(() => vi.advanceTimersByTime(300));
  expect(lastAddress()).toBe("/dashboard/myjobs/shared?period=week&q=QA");
});

// The first version's address `offers=1` meant «offers only»; a filter change
// keeps that meaning as `stage=offer`.
test("a filter change keeps the old offers-only address as the offer stage", () => {
  setAddress("?offers=1");
  render(<SharedBankFilters query="" period="all" person={person} />);
  fireEvent.click(screen.getByRole("button", { name: "Filter by student" }));
  fireEvent.click(screen.getByRole("option", { name: "Maria" }));
  expect(lastAddress()).toBe("/dashboard/myjobs/shared?name=Maria&stage=offer");
});

// The shared bank student picker finds a student by their name and keeps
// existing filters when applying or clearing the selected student.
test("searches students by surname and allows clearing the selection", () => {
  setAddress("?period=week&page=3");
  const students = {
    param: "student" as const,
    value: "",
    options: [
      { value: "11", label: "Олена Коваль" },
      { value: "12", label: "Тарас" },
    ],
  };
  const { rerender } = render(<SharedBankFilters query="" period="week" person={students} />);
  fireEvent.click(screen.getByRole("button", { name: "Student job banks" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Search by name" }), { target: { value: "КОВАЛЬ" } });
  expect(screen.queryByRole("option", { name: "Тарас" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("option", { name: "Олена Коваль" }));
  expect(lastAddress()).toBe("/dashboard/myjobs/shared?period=week&student=11");

  setAddress("?period=week&student=11");
  rerender(<SharedBankFilters query="" period="week" person={{ ...students, value: "11" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Student job banks" }));
  fireEvent.click(screen.getByRole("option", { name: "All students" }));
  expect(lastAddress()).toBe("/dashboard/myjobs/shared?period=week");
});
