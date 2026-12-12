// Requirement (code review of R7, 2026-12-10): fonts are registered afresh
// for every PDF, so two PDFs must never be laid out at once — the live
// preview and «Download» run one after the other, and one that fails does
// not hold up the next. In Node fonts load from disk at once, so the race is
// shown here on the queue itself.
import { onePdfAtATime } from "@/components/pdf-export/fonts";

const deferred = () => {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

it("starts a PDF only when the one before has finished", async () => {
  const log: string[] = [];
  const first = deferred();
  const a = onePdfAtATime(async () => {
    log.push("a start");
    await first.promise;
    log.push("a end");
    return "a";
  });
  const b = onePdfAtATime(async () => {
    log.push("b start");
    return "b";
  });
  await new Promise((r) => setTimeout(r, 10));
  expect(log).toEqual(["a start"]);
  first.resolve();
  expect(await Promise.all([a, b])).toEqual(["a", "b"]);
  expect(log).toEqual(["a start", "a end", "b start"]);
});

it("goes on after a PDF that failed", async () => {
  const failed = onePdfAtATime(async () => {
    throw new Error("broken");
  });
  const next = onePdfAtATime(async () => "drawn");
  await expect(failed).rejects.toThrow("broken");
  await expect(next).resolves.toBe("drawn");
});

it("is the way the resume and cover-letter PDFs are made", async () => {
  const fs = await import("fs");
  for (const f of [
    "src/components/profile/resume-pdf/generateResumePdf.tsx",
    "src/components/profile/cover-letter-pdf/generateCoverLetterPdf.tsx",
  ]) {
    expect(fs.readFileSync(f, "utf8")).toMatch(/return onePdfAtATime\(\(\) => draw\w+\(/);
  }
});
