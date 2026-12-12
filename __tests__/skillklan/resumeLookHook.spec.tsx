// Requirement — owner 2026-12-09 («Так, R2»): the resume editor shows each
// resume in its own look, behind «Шаблони резюме» (D171):
//   · on: a resume that kept a look opens in it, whatever the browser chose
//     last; a resume that kept none starts from the browser's last choice;
//     a change is saved to that resume — once, the last value, not on every
//     step of a stepper — and still saved when the page is left at once;
//   · off: the resume is not read and nothing is saved to it; the browser's
//     last choice is used, as before R2.
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON } from "@/skillklan/features";
import { APP_CONSTANTS } from "@/lib/constants";
import { RESUME_TEMPLATE_DEFAULTS } from "@/models/resumeExport.model";

const { saveResumeExportSettings } = vi.hoisted(() => ({
  saveResumeExportSettings: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/actions/profile/resumeLook", () => ({ saveResumeExportSettings }));

import { useResumeExportSettings } from "@/components/profile/resume-container/useResumeExportSettings";

const KEY = APP_CONSTANTS.RESUME_EXPORT_SETTINGS_STORAGE_KEY;
const browserChoice = { ...RESUME_TEMPLATE_DEFAULTS.professional, fontSize: 12 };
const resumeLook = { ...RESUME_TEMPLATE_DEFAULTS.harvard, fontSize: 11 };

const wrap = (on: boolean) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <FeaturesProvider value={{ ...ALL_FEATURES_ON, resumeTemplates: on }}>{children}</FeaturesProvider>;
  };

beforeEach(() => {
  vi.useFakeTimers();
  saveResumeExportSettings.mockClear();
  localStorage.clear();
  localStorage.setItem(KEY, JSON.stringify(browserChoice));
});
afterEach(() => vi.useRealTimers());

describe("switch on", () => {
  it("a resume that kept a look opens in it, not in the browser's choice", () => {
    const { result } = renderHook(
      () => useResumeExportSettings(true, { id: "r1", exportSettings: JSON.stringify(resumeLook) }),
      { wrapper: wrap(true) },
    );
    expect(result.current.settings).toEqual(resumeLook);
  });

  it("a resume that kept none starts from the browser's last choice", () => {
    const { result } = renderHook(() => useResumeExportSettings(true, { id: "r1", exportSettings: null }), {
      wrapper: wrap(true),
    });
    expect(result.current.settings).toEqual(browserChoice);
  });

  it("saves the last value to that resume once, after the steps stop", async () => {
    const { result } = renderHook(() => useResumeExportSettings(true, { id: "r1", exportSettings: null }), {
      wrapper: wrap(true),
    });
    for (const fontSize of [12.5, 13, 13.5]) {
      act(() => result.current.setSettings({ ...result.current.settings, fontSize }));
      await act(() => vi.advanceTimersByTimeAsync(100));
    }
    expect(saveResumeExportSettings).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(saveResumeExportSettings).toHaveBeenCalledTimes(1);
    expect(saveResumeExportSettings).toHaveBeenCalledWith("r1", { ...browserChoice, fontSize: 13.5 });
  });

  it("leaving the page at once still saves the last pick", () => {
    const { result, unmount } = renderHook(
      () => useResumeExportSettings(true, { id: "r1", exportSettings: null }),
      { wrapper: wrap(true) },
    );
    act(() => result.current.setSettings({ ...result.current.settings, template: "harvard" }));
    unmount();
    expect(saveResumeExportSettings).toHaveBeenCalledTimes(1);
    expect((saveResumeExportSettings.mock.calls[0] as unknown[])[1]).toMatchObject({ template: "harvard" });
  });
});

describe("switch off", () => {
  it("ignores what the resume kept and saves nothing to it", async () => {
    const { result } = renderHook(
      () => useResumeExportSettings(true, { id: "r1", exportSettings: JSON.stringify(resumeLook) }),
      { wrapper: wrap(false) },
    );
    expect(result.current.settings).toEqual(browserChoice);
    act(() => result.current.setSettings({ ...result.current.settings, fontSize: 13 }));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(saveResumeExportSettings).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(KEY)!).fontSize).toBe(13);
  });
});
