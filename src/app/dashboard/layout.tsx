import { cookies } from "next/headers";
import Header from "@/components/Header";
import Sidebar from "@/components/Sidebar";
import { ActivityProvider } from "@/context/ActivityContext";
import { GlobalActivityBanner } from "@/components/activities/GlobalActivityBanner";
import { SidebarProvider } from "@/context/SidebarContext";
import SidebarInset from "@/components/SidebarInset";
import { RightRailProvider } from "@/context/RightRailContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { AgentChatProvider } from "@/components/agent/AgentChatProvider";
import { AgentChatPanel } from "@/components/agent/AgentChatPanel";
import { getChatConversation } from "@/actions/agentChat.actions";
import { APP_CONSTANTS } from "@/lib/constants";
import { getCurrentUser } from "@/utils/user.utils";
import StaleSessionSignOut from "@/components/StaleSessionSignOut";
import { signOut } from "@/auth";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { getFeatureFlags } from "@/skillklan/featureFlags";
import { SIGNED_OUT_COOKIE, SIGNED_OUT_PATH, cabinetLink } from "@/skillklan/cabinetLink";
import { SESSION_MAX_AGE_S } from "@/auth.config";
import { isAdminSession } from "@/skillklan/cabinetAdmin";
import { CatalogProvider } from "@/context/CatalogContext";
import { listCatalog, listMyPendingValues } from "@/skillklan/catalog/catalog";
import { onboardingRequired } from "@/skillklan/onboarding/state";
import { OnboardingProvider } from "@/components/onboarding/OnboardingProvider";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const sidebarCookie = cookieStore.get(APP_CONSTANTS.SIDEBAR_STORAGE_KEY);
  const initialExpanded = sidebarCookie ? sidebarCookie.value === "true" : true;
  // Loaded here rather than in the client: avoids an empty-panel flash on
  // every load, and the race where a message sent before hydration completes
  // is merged against an empty transcript and then persisted.
  // SkillKlan feature switches, read once here and handed to the browser.
  const features = await getFeatureFlags();
  // No chat while AI is switched off: nothing to load.
  const conversation = features.ai ? await getChatConversation() : { data: [] };
  const user = await getCurrentUser();
  const isAdmin = await isAdminSession();
  // The shared catalog, only while its switch is on: the job form offers it.
  const catalog = features.catalog ? await listCatalog() : null;
  const pending = features.catalog && user ? await listMyPendingValues(user.id) : [];

  const signOutAction = async () => {
    "use server";
    // ?signedout and the cookie: the sign-in page stays put instead of hopping to the
    // cabinet (D217) — now and on later visits, until a sign-in from the cabinet.
    (await cookies()).set(SIGNED_OUT_COOKIE, "1", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_S,
    });
    await signOut({ redirectTo: SIGNED_OUT_PATH });
  };
  // A stale session is not a sign-out: plain /signin hops through the cabinet and
  // comes back with a fresh row, no click (D217).
  const staleSignOutAction = async () => {
    "use server";
    await signOut({ redirectTo: "/signin" });
  };

  // The session outlived the database it was minted against: middleware still
  // passes the signed cookie, but the user row is gone and every scoped query
  // would read as empty rather than unauthorized.
  if (!user) {
    return <StaleSessionSignOut signOutAction={staleSignOutAction} />;
  }
  // The onboarding video (D118): on until it is watched to the end or skipped (D208); never for the admin or the QA
  // moderator. Read from this app's own settings — which video (student or mentor) the browser asks later.
  const mustWatch = await onboardingRequired(user.id, isAdmin);

  return (
    <FeaturesProvider value={features}>
      <CatalogProvider value={catalog} pending={pending}>
      <OnboardingProvider required={mustWatch}>
      <ActivityProvider>
        <SidebarProvider initialExpanded={initialExpanded}>
          <RightRailProvider>
            <NotificationProvider>
              <AgentChatProvider initialMessages={conversation.data ?? []}>
                <div className="flex min-h-screen w-full flex-col bg-muted/40">
                  <Sidebar user={user} signOutAction={signOutAction} cabinetUrl={cabinetLink()} isAdmin={isAdmin} />
                  <SidebarInset>
                    <Header signOutAction={signOutAction} />
                    {features.activities && <GlobalActivityBanner />}
                    {/* Container, not viewport, queries: the docked chat panel
                      shrinks this box without changing the viewport width. */}
                    <main className="@container/main flex-1 p-4 sm:px-4 sm:py-0">
                      <div className="items-start gap-4 md:gap-4 @3xl/main:grid @3xl/main:grid-cols-3">
                        {children}
                      </div>
                    </main>
                  </SidebarInset>
                  {/* Portaled, so it sits outside the 3-column grid and needs no
                    col-span-3 wrapper. */}
                  <AgentChatPanel />
                </div>
              </AgentChatProvider>
            </NotificationProvider>
          </RightRailProvider>
        </SidebarProvider>
      </ActivityProvider>
      </OnboardingProvider>
      </CatalogProvider>
    </FeaturesProvider>
  );
}
