// Requirement — the owner, 2026-12-09 (D171): the 30 catalog resume templates
// (D170) go behind a switch in Settings → «Функції», off at launch. Off: the
// Template list of the resume PDF export offers «Простий» and «Професійний»
// only, and a catalog template saved in the browser before (or asked for by a
// page opened before the switch went off) falls back to «Простий». On (the
// pair): all 32. It is its own key: every other switch off, this one on → the
// catalog is offered.
import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ExportSettingsPanel } from "@/components/profile/export-pdf-dialog/ExportSettingsPanel";
import { useResumeExportSettings } from "@/components/profile/resume-container/useResumeExportSettings";
import { APP_CONSTANTS } from "@/lib/constants";
import {
  defaultResumeExportSettings,
  RESUME_TEMPLATE_DEFAULTS,
} from "@/models/resumeExport.model";
import {
  ALL_FEATURES_ON,
  FEATURES,
  resolveFeatureFlags,
  type FeatureFlags,
} from "@/skillklan/features";

const KEY = APP_CONSTANTS.RESUME_EXPORT_SETTINGS_STORAGE_KEY;

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
});
beforeEach(() => localStorage.clear());

const flags = (resumeTemplates: boolean, others = true): FeatureFlags => ({
  ...(Object.fromEntries(
    Object.keys(ALL_FEATURES_ON).map((k) => [k, others]),
  ) as FeatureFlags),
  resumeTemplates,
});

const wrapper = (value: FeatureFlags) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <FeaturesProvider value={value}>{children}</FeaturesProvider>
  );
  return Wrapper;
};

const optionsShown = async (value: FeatureFlags) => {
  const user = userEvent.setup();
  render(
    <FeaturesProvider value={value}>
      <ExportSettingsPanel settings={defaultResumeExportSettings} onChange={vi.fn()} />
    </FeaturesProvider>,
  );
  await user.click(screen.getByRole("combobox", { name: "Template" }));
  return screen.getAllByRole("option").map((o) => o.textContent);
};

it("is off at launch, in the job-search group", () => {
  expect(resolveFeatureFlags([]).resumeTemplates).toBe(false);
  expect(FEATURES.resumeTemplates.group).toBe("jobs");
});

describe("the Template list", () => {
  it("off: Simple and Professional only", async () => {
    expect(await optionsShown(flags(false))).toEqual(["Simple", "Professional"]);
  });

  it("on: the two and all thirty catalog templates", async () => {
    const options = await optionsShown(flags(true));
    expect(options).toHaveLength(32);
    expect(options.slice(0, 3)).toEqual(["Simple", "Professional", "Harvard"]);
  });

  it("its own key: every other switch off, this one on → the catalog is there", async () => {
    expect(await optionsShown(flags(true, false))).toHaveLength(32);
  });
});

describe("a catalog template saved in the browser", () => {
  const saved = { ...RESUME_TEMPLATE_DEFAULTS.harvard, showPageNumbers: false };

  it.each([
    [false, "simple"],
    [true, "harvard"],
  ])("switch %s → the export uses %s", async (on, expected) => {
    localStorage.setItem(KEY, JSON.stringify(saved));
    const { result } = renderHook(() => useResumeExportSettings(true), {
      wrapper: wrapper(flags(on)),
    });
    await vi.waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.settings.template).toBe(expected);
  });

  it.each([
    [false, "simple"],
    [true, "junior-qa"],
  ])("asked for by an open page, switch %s → %s", async (on, expected) => {
    const { result } = renderHook(() => useResumeExportSettings(true), {
      wrapper: wrapper(flags(on)),
    });
    await vi.waitFor(() => expect(result.current.ready).toBe(true));
    act(() =>
      result.current.setSettings({
        ...RESUME_TEMPLATE_DEFAULTS["junior-qa"],
      }),
    );
    expect(result.current.settings.template).toBe(expected);
  });

  it("Professional is not a catalog template: kept with the switch off", async () => {
    localStorage.setItem(KEY, JSON.stringify(RESUME_TEMPLATE_DEFAULTS.professional));
    const { result } = renderHook(() => useResumeExportSettings(true), {
      wrapper: wrapper(flags(false)),
    });
    await vi.waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.settings.template).toBe("professional");
  });
});
