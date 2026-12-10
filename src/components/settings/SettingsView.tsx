"use client";

import { useState } from "react";
import AiSettings from "@/components/settings/AiSettings";
import AiUsageSettings from "@/components/settings/AiUsageSettings";
import ApiKeySettings from "@/components/settings/ApiKeySettings";
import ClaudeSettings from "@/components/settings/ClaudeSettings";
import DataSettings from "@/components/settings/DataSettings";
import DisplaySettings from "@/components/settings/DisplaySettings";
import FeatureSettings from "@/components/settings/FeatureSettings";
import SettingsSidebar, { type SettingsSection } from "@/components/settings/SettingsSidebar";
import { useTranslations } from "@/i18n/client";
import { useFeatures } from "@/context/FeaturesContext";
import type { FeatureFlags } from "@/skillklan/features";

// `features` — only for an admin (app/dashboard/settings/page.tsx decides);
// everyone else gets null, and «Функції» is not there at all. `claudeAddress`
// — the MCP endpoint to give Claude (null if the server cannot name it).
function SettingsView({
  features,
  claudeAddress = null,
}: {
  features: FeatureFlags | null;
  claudeAddress?: string | null;
}) {
  const t = useTranslations("settings");
  const { ai, claude } = useFeatures();
  // The AI sections are not there while the `ai` switch is off.
  const [chosen, setActiveSection] = useState<SettingsSection>("ai-provider");
  const aiSection = chosen === "ai-provider" || chosen === "ai-usage" || chosen === "api-keys";
  const hidden = (!ai && aiSection) || (!claude && chosen === "claude");
  const activeSection: SettingsSection = hidden ? "appearance" : chosen;

  return (
    <div className="flex flex-col col-span-3">
      <h3 className="text-2xl font-semibold leading-none tracking-tight mb-4">
        {t("page.title")}
      </h3>
      <div className="flex gap-3 sm:gap-6">
        <SettingsSidebar
          activeSection={activeSection}
          onSectionChange={setActiveSection}
          showFeatures={features !== null}
          showAi={ai}
          showClaude={claude}
        />
        <div className="flex-1 min-w-0">
          {activeSection === "ai-provider" && <AiSettings />}
          {activeSection === "ai-usage" && <AiUsageSettings />}
          {activeSection === "api-keys" && <ApiKeySettings />}
          {activeSection === "claude" && <ClaudeSettings address={claudeAddress} />}
          {activeSection === "appearance" && <DisplaySettings />}
          {activeSection === "data" && <DataSettings />}
          {activeSection === "features" && features && <FeatureSettings initial={features} />}
        </div>
      </div>
    </div>
  );
}

export default SettingsView;
