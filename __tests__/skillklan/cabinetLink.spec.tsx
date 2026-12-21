// Requirement — the owner, 2026-10-18 (D71, D72): SkillKlan Job opens in the
// cabinet's own tab, and its menu has «Кабінет» to go back in one click,
// however many pages were opened in Job. In the side menu and in the phone
// menu; to the server's CABINET_URL (the address the sign-in trusts), in this
// same tab. No address, or not an http(s) one → no item (never a «javascript:»
// link).
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/skillklan/featureFlags", () => ({ getFeatureFlags: vi.fn(async () => ({ activities: false })) }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/dashboard/interviews") }));
vi.mock("@/context/NotificationContext", () => ({
  useNotifications: () => ({ summary: { unread: 0, unreadErrors: 0 }, refresh: vi.fn() }),
}));
vi.mock("@/components/SidebarToggle", () => ({ default: () => null }));
vi.mock("@/components/AgentChatTrigger", () => ({ AgentChatTrigger: () => null }));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));

import { cabinetJobEntryLink, cabinetLink } from "@/skillklan/cabinetLink";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";
import { SidebarProvider } from "@/context/SidebarContext";

const CABINET = "https://app.skillklan.com.ua/";
const user = { id: "1", name: "Test User", email: "test@example.invalid" };

afterEach(() => {
  delete process.env.CABINET_URL;
});

describe("the cabinet's address", () => {
  it.each([
    ["https://app.skillklan.com.ua", "https://app.skillklan.com.ua/"],
    ["  https://app.skillklan.com.ua/  ", "https://app.skillklan.com.ua/"],
    ["http://localhost:5173", "http://localhost:5173/"],
  ])("%j → %s", (raw, link) => {
    expect(cabinetLink({ CABINET_URL: raw })).toBe(link);
  });

  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["a script", "javascript:alert(1)"],
    ["not an address", "app.skillklan.com.ua"],
    ["another scheme", "ftp://app.skillklan.com.ua"],
  ])("%s → no link", (_label, raw) => {
    expect(cabinetLink({ CABINET_URL: raw })).toBeNull();
  });
});

// D217 (owner 2026-12-21): signing in goes through the cabinet's /job — the
// same validated CABINET_URL, the path replaced, never anything else.
describe("the cabinet's sign-in address for Job", () => {
  it.each([
    ["the cabinet's root", "https://app.skillklan.com.ua", "https://app.skillklan.com.ua/job"],
    ["with a path", "https://app.skillklan.com.ua/profile?x=1", "https://app.skillklan.com.ua/job"],
  ])("%s → /job on it", (_label, raw, link) => {
    expect(cabinetJobEntryLink({ CABINET_URL: raw })).toBe(link);
  });

  it.each([["unset", undefined], ["javascript:", "javascript:alert(1)"]])("%s → none", (_label, raw) => {
    expect(cabinetJobEntryLink({ CABINET_URL: raw })).toBeNull();
  });
});

describe("the side menu", () => {
  const renderSidebar = (cabinetUrl: string | null) =>
    render(
      <SidebarProvider initialExpanded>
        <Sidebar user={user} signOutAction={() => {}} cabinetUrl={cabinetUrl} />
      </SidebarProvider>,
    );

  it("«Cabinet» goes to the cabinet in this same tab", () => {
    renderSidebar(CABINET);
    const link = screen.getByRole("link", { name: "Cabinet" });
    expect(link).toHaveAttribute("href", CABINET);
    expect(link).not.toHaveAttribute("target");
    expect(link).not.toHaveAttribute("aria-current");
  });

  // D217: the «Кабінет | Job» switcher, the same as at the top of the cabinet's menu.
  it("«Cabinet | Job» switcher: Job is current, Cabinet is the way back", () => {
    renderSidebar(CABINET);
    const group = screen.getByRole("group", { name: "SkillKlan products" });
    expect(group).toContainElement(screen.getByRole("link", { name: "Cabinet" }));
    expect(screen.getByText("Job", { selector: "span" })).toHaveAttribute("aria-current", "page");
  });

  it("a collapsed rail — no switcher, the «Cabinet» icon item stays", () => {
    render(
      <SidebarProvider initialExpanded={false}>
        <Sidebar user={user} signOutAction={() => {}} cabinetUrl={CABINET} />
      </SidebarProvider>,
    );
    expect(screen.queryByRole("group", { name: "SkillKlan products" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cabinet" })).toHaveAttribute("href", CABINET);
  });

  it("no address → no item; the rest of the menu is there", () => {
    renderSidebar(null);
    expect(screen.queryByRole("link", { name: "Cabinet" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Interviews" })).toBeInTheDocument();
  });
});

describe("the phone menu", () => {
  const openMenu = async () => {
    render(await Header());
    await userEvent.setup().click(screen.getByRole("button", { name: "Toggle Menu" }));
  };

  it("«Cabinet» goes to the cabinet in this same tab", async () => {
    process.env.CABINET_URL = "https://app.skillklan.com.ua";
    await openMenu();
    const link = screen.getByRole("link", { name: "Cabinet" });
    expect(link).toHaveAttribute("href", CABINET);
    expect(link).not.toHaveAttribute("target");
  });

  it("the phone menu has the same switcher", async () => {
    process.env.CABINET_URL = "https://app.skillklan.com.ua";
    await openMenu();
    expect(screen.getByRole("group", { name: "SkillKlan products" })).toContainElement(screen.getByRole("link", { name: "Cabinet" }));
  });

  // Owner 2026-12-21: on an iPhone the phone menu did not scroll — it is longer than the screen, and the sheet had
  // no scroll of its own, so the items below the fold were out of reach. jsdom has no layout: this guards the class.
  it("the menu scrolls inside the sheet, not the page behind", async () => {
    await openMenu();
    expect(screen.getByRole("dialog")).toHaveClass("overflow-y-auto", "overscroll-contain");
  });

  it("no address → no item; the rest of the menu is there", async () => {
    await openMenu();
    expect(screen.queryByRole("link", { name: "Cabinet" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Interviews" })).toBeInTheDocument();
  });
});
