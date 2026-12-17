import { render, screen, within } from "@testing-library/react";
import { setTestLocale } from "../helpers/i18n";
import { SharedBankTable } from "@/components/myjobs/SharedBankTable";
import type { BankRow } from "@/skillklan/jobBankView";

const row = (company: string, firstName: string | null = "Maria"): BankRow => ({
  id: `job-${company}`,
  company,
  title: "QA",
  jobUrl: null,
  applied: true,
  appliedDate: new Date("2026-12-10T10:00:00Z"),
  createdAt: new Date("2026-12-10T10:00:00Z"),
  status: { value: "applied", label: "Applied" },
  stages: [],
  firstName,
});
const back = "/dashboard/myjobs/shared?stage=interview&page=2";
const sort = { date: "/d", company: "/c", current: "date" as const };
const cardLinks = () =>
  within(screen.getByTestId("shared-job-cards")).getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/dashboard/interviews"));

// UI review of #159: a phone card has no column header, so its link says what
// it counts — interview recordings — and is a 40 px finger target; the link
// carries the bank's own address, page and filters included, as the way back.
test("a card's recordings link says what it counts, is tall enough and carries the way back", async () => {
  const recordings = new Map([["globallogic", 2], ["eleks", 1]]);
  render(await SharedBankTable({ rows: [row("GlobalLogic"), row("Eleks", null)], recordings, showStudent: true, sort, back }));
  const [two, one] = cardLinks();
  expect(two).toHaveTextContent("2 interview recordings");
  expect(one).toHaveTextContent("1 interview recording");
  expect(two).toHaveClass("min-h-10");
  expect(new URL(two.getAttribute("href")!, "https://x.invalid").searchParams.get("back")).toBe(back);
});

test("Ukrainian plural forms of the card's link", async () => {
  setTestLocale("uk");
  const recordings = new Map([["a", 1], ["b", 2], ["c", 5]]);
  render(await SharedBankTable({ rows: [row("A"), row("B"), row("C")], recordings, showStudent: true, sort, back }));
  expect(cardLinks().map((a) => a.textContent?.trim())).toEqual(["1 запис співбесіди", "2 записи співбесід", "5 записів співбесід"]);
});
