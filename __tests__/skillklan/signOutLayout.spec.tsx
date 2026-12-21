// Requirement — D217 (owner 2026-12-21, «А + В»): /signin without a session hops to the cabinet, which
// signs the person straight back in if its own session is alive. So signing out must land on the sign-in
// page with the «signed out» flag (it stays put), while a stale session (the user row is gone) is not a
// sign-out: plain /signin, so the hop brings the person back with a fresh row and no click.
import { render } from "@testing-library/react";

const flags = vi.hoisted(() => ({ value: { activities: false } }));
const sidebar = vi.hoisted(() => ({ props: null as null | { cabinetUrl?: string | null; isAdmin?: boolean; signOutAction?: () => Promise<void> } }));
const admin = vi.hoisted(() => ({ value: false }));

vi.mock("@/skillklan/featureFlags", () => ({ getFeatureFlags: vi.fn(async () => flags.value) }));
const setCookie = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: setCookie }) }));
const signOut = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ signOut }));
vi.mock("@/skillklan/cabinetAdmin", () => ({ isAdminSession: async () => admin.value }));
const currentUser = vi.hoisted(() => ({ value: { id: "u1", name: "A", email: "a@example.invalid" } as null | Record<string, string> }));
vi.mock("@/utils/user.utils", () => ({ getCurrentUser: async () => currentUser.value }));
vi.mock("@/actions/agentChat.actions", () => ({ getChatConversation: async () => ({ data: [] }) }));
const required = vi.hoisted(() => ({ fn: vi.fn(async (_userId: string, _isAdmin: boolean) => true) }));
vi.mock("@/skillklan/onboarding/state", () => ({ onboardingRequired: required.fn }));
const provider = vi.hoisted(() => ({ props: null as null | { required: boolean } }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({
  OnboardingProvider: (props: { required: boolean; children: unknown }) => {
    provider.props = props;
    return props.children;
  },
}));
const passthrough = vi.hoisted(() => ({ children }: { children: unknown }) => children);
vi.mock("@/context/ActivityContext", () => ({ ActivityProvider: passthrough }));
vi.mock("@/context/NotificationContext", () => ({ NotificationProvider: passthrough }));
vi.mock("@/components/agent/AgentChatProvider", () => ({
  AgentChatProvider: passthrough,
  useAgentChat: () => ({ isOpen: false, panelWidth: 0, isResizing: false }),
}));
vi.mock("@/components/agent/AgentChatPanel", () => ({ AgentChatPanel: () => null }));
vi.mock("@/components/Sidebar", () => ({
  default: (props: { cabinetUrl?: string | null; isAdmin?: boolean; signOutAction?: () => Promise<void> }) => {
    sidebar.props = props;
    return null;
  },
}));
vi.mock("@/components/Header", () => ({ default: () => null }));
vi.mock("@/components/activities/GlobalActivityBanner", () => ({
  GlobalActivityBanner: () => <div data-testid="activity-banner" />,
}));

const stale = vi.hoisted(() => ({ action: null as null | (() => Promise<void>) }));
vi.mock("@/components/StaleSessionSignOut", () => ({
  default: ({ signOutAction }: { signOutAction: () => Promise<void> }) => {
    stale.action = signOutAction;
    return null;
  },
}));

import RootLayout from "@/app/dashboard/layout";

beforeEach(() => {
  signOut.mockClear();
  setCookie.mockClear();
  sidebar.props = null;
  stale.action = null;
});

it("signing out lands on /signin?signedout=1 — the page that does not hop back to the cabinet", async () => {
  currentUser.value = { id: "u1", name: "A", email: "a@example.invalid" };
  render(await RootLayout({ children: null }));
  await sidebar.props?.signOutAction?.();
  expect(signOut).toHaveBeenCalledWith({ redirectTo: "/signin?signedout=1" });
  // …and the stop outlives the address: a later visit or another tab stays put too (architecture review).
  expect(setCookie).toHaveBeenCalledWith("sk_signed_out", "1", expect.objectContaining({ httpOnly: true, maxAge: 8 * 60 * 60 }));
});

it("a stale session signs out to plain /signin — no «you signed out», the hop brings the person back", async () => {
  currentUser.value = null;
  render(await RootLayout({ children: null }));
  await stale.action?.();
  expect(signOut).toHaveBeenCalledWith({ redirectTo: "/signin" });
  expect(setCookie).not.toHaveBeenCalled();
});
