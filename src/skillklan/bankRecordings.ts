import "server-only";
import { isRecordingsConfigured, listRecordings } from "./interviewRecordings";
import { recordingCounts } from "./jobBankView";

// Recording counts by company key for the shared job bank's «N recordings →»
// (D212). Every filter change renders the page again, so a cold or failing
// Drive must not hold it or be asked again on each click:
// - the library is read at most once at a time — everyone waits for that one;
// - the page waits at most WAIT_MS — without an answer the table simply has
//   no recording links;
// - after a failure Drive is left alone for RETRY_MS.
const WAIT_MS = 3000;
const RETRY_MS = 60_000;

const state = (globalThis.skillklanBankRecordings ??= { pending: null, failedAt: 0 });

declare global {
  var skillklanBankRecordings:
    | { pending: Promise<Map<string, number>> | null; failedAt: number }
    | undefined;
}

export async function loadRecordingCounts(): Promise<Map<string, number>> {
  if (!isRecordingsConfigured()) return new Map();
  if (state.failedAt && Date.now() - state.failedAt < RETRY_MS) return new Map();
  state.pending ??= listRecordings()
    .then((recordings) => {
      state.failedAt = 0;
      return recordingCounts(recordings);
    })
    .catch((error: unknown) => {
      state.failedAt = Date.now();
      console.error("[job-bank] recordings list failed", error instanceof Error ? error.message : "unknown");
      return new Map<string, number>();
    })
    .finally(() => {
      state.pending = null;
    });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      state.pending,
      new Promise<Map<string, number>>((resolve) => {
        timer = setTimeout(() => resolve(new Map()), WAIT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Tests only.
export function resetBankRecordings() {
  state.pending = null;
  state.failedAt = 0;
}
