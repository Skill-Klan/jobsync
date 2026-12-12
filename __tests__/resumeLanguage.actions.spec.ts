// Requirement — everything of the resume builder stays behind «Шаблони
// резюме»: with it off, the language actions change nothing even when called
// directly (code review of R7, 2026-12-10). With it on, they reach the
// database side (covered on a real database by resumeTranslation.db.spec).
const off = vi.hoisted(() => ({ value: true }));
vi.mock("@/skillklan/featureFlags", () => ({ isFeatureOff: vi.fn(async () => off.value) }));
const makeTranslation = vi.fn();
const changeLanguage = vi.fn();
vi.mock("@/actions/profile/resumeTranslation", async (orig) => ({
  ...(await orig<typeof import("@/actions/profile/resumeTranslation")>()),
  makeTranslation: (...a: unknown[]) => makeTranslation(...a),
  changeLanguage: (...a: unknown[]) => changeLanguage(...a),
}));
vi.mock("@/utils/user.utils", () => ({ getCurrentUser: vi.fn(async () => ({ id: "user-1" })) }));
vi.mock("@/lib/db", () => ({ default: {} }));

import { createResumeTranslation, setResumeLanguage } from "@/actions/profile.actions";

beforeEach(() => vi.clearAllMocks());

describe("the language actions with «Шаблони резюме» off", () => {
  beforeEach(() => {
    off.value = true;
  });
  it("make no version", async () => {
    const result = await createResumeTranslation("r1");
    expect(result.success).toBe(false);
    expect(makeTranslation).not.toHaveBeenCalled();
  });
  it("change no language", async () => {
    const result = await setResumeLanguage("r1", "uk");
    expect(result.success).toBe(false);
    expect(changeLanguage).not.toHaveBeenCalled();
  });
});

describe("the language actions with it on", () => {
  beforeEach(() => {
    off.value = false;
  });
  it("make the version for the signed-in person", async () => {
    makeTranslation.mockResolvedValue({ id: "en1", language: "en", created: true });
    expect(await createResumeTranslation("r1")).toEqual({ success: true, data: { id: "en1", language: "en", created: true } });
    expect(makeTranslation).toHaveBeenCalledWith(expect.anything(), "user-1", "r1");
  });
  it("change the language for the signed-in person", async () => {
    changeLanguage.mockResolvedValue(undefined);
    expect(await setResumeLanguage("r1", "uk")).toEqual({ success: true });
    expect(changeLanguage).toHaveBeenCalledWith(expect.anything(), "user-1", "r1", "uk");
  });
});
