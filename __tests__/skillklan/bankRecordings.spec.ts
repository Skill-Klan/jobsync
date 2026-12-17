// @vitest-environment node
const drive = vi.hoisted(() => ({ configured: vi.fn(() => true), list: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/skillklan/interviewRecordings", () => ({
  isRecordingsConfigured: drive.configured,
  listRecordings: drive.list,
}));

import { loadRecordingCounts, resetBankRecordings } from "@/skillklan/bankRecordings";

beforeEach(() => {
  resetBankRecordings();
  drive.list.mockReset();
  drive.configured.mockReturnValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

// Requirement (code review of D209): every filter change renders the shared
// bank again, so the library is read once for everyone waiting, not once per
// render; and a failing Drive is left alone for a minute instead of being
// asked again on each click.
test("readers waiting at the same time share one library read", async () => {
  let finish!: (value: { company: string | null }[]) => void;
  drive.list.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const first = loadRecordingCounts();
  const second = loadRecordingCounts();
  finish([{ company: "GlobalLogic" }, { company: "globallogic" }]);
  expect(await first).toEqual(new Map([["globallogic", 2]]));
  expect(await second).toEqual(new Map([["globallogic", 2]]));
  expect(drive.list).toHaveBeenCalledTimes(1);
  // Once answered, the next render asks again (the library keeps its own 5-minute cache).
  drive.list.mockResolvedValue([]);
  await loadRecordingCounts();
  expect(drive.list).toHaveBeenCalledTimes(2);
});

test("after a failure Drive is not asked again for a minute", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  drive.list.mockRejectedValue(new Error("drive down"));
  expect(await loadRecordingCounts()).toEqual(new Map());
  expect(await loadRecordingCounts()).toEqual(new Map());
  expect(drive.list).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + 61_000);
  drive.list.mockResolvedValue([{ company: "Eleks" }]);
  expect(await loadRecordingCounts()).toEqual(new Map([["eleks", 1]]));
  expect(drive.list).toHaveBeenCalledTimes(2);
});

test("a slow library does not hold the page past 3 s — no links then", async () => {
  drive.list.mockReturnValue(new Promise(() => {}));
  const started = Date.now();
  expect(await loadRecordingCounts()).toEqual(new Map());
  expect(Date.now() - started).toBeGreaterThanOrEqual(2900);
  expect(Date.now() - started).toBeLessThan(4500);
}, 8000);

test("without a library configured Drive is never asked", async () => {
  drive.configured.mockReturnValue(false);
  expect(await loadRecordingCounts()).toEqual(new Map());
  expect(drive.list).not.toHaveBeenCalled();
  drive.configured.mockReturnValue(true);
  drive.list.mockResolvedValue([]);
  await loadRecordingCounts();
  expect(drive.list).toHaveBeenCalledTimes(1);
});
