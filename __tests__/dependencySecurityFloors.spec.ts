// @vitest-environment node
// Security fixes we have shipped, pinned as floors on what the lockfile
// actually installs. Each row is one Dependabot advisory we closed: a
// version below the floor anywhere in the tree means the fix was lost —
// typically to a lockfile regeneration or a careless downgrade.
import fs from "fs";
import path from "path";

type Floor = {
  pkg: string;
  // First patched version, from the advisory — not from what is installed.
  min: string;
  advisories: string[];
};

const FLOORS: Floor[] = [
  // Cache poisoning of SSG/ISR pages, cross-user content substitution.
  { pkg: "next", min: "15.5.27", advisories: ["GHSA-4jqv-mc3x-m676", "GHSA-mcj8-r9mp-w47p"] },
  // DoS through Server Actions in the App Router; RCE in image optimization
  // through a vulnerable sharp (ours is already pinned >= 0.35.5 below).
  { pkg: "next", min: "15.5.28", advisories: ["GHSA-p3m5-59mp-jv5r", "GHSA-2464-fhr4-w9xw"] },
  // HttpOnly cookies echoed in a public header on Edge route handlers; SVG
  // reaching the image optimizer despite dangerouslyAllowSVG: false; response
  // framing not matching the body when a route returns a fetched response
  // (the interview-recordings stream forwards Google Drive's body).
  {
    pkg: "next",
    min: "15.5.29",
    advisories: ["GHSA-f3mh-rxg3-f5g2", "GHSA-7qx7-33qx-rqx2", "GHSA-pc58-hwjq-p385"],
  },
  // XSS when attacker-provided HTML is pasted into the editor.
  { pkg: "prosemirror-view", min: "1.42.3", advisories: ["GHSA-c8x8-7fp4-3x9w"] },
  // Bundled libheif and librsvg: memory bugs, possible RCE on untrusted images.
  { pkg: "sharp", min: "0.35.5", advisories: ["GHSA-rgj7-g3m4-5g8c", "GHSA-wq5f-xc86-pv6w"] },
  // Event-loop DoS from huge section offsets in an indexed source map.
  { pkg: "source-map-js", min: "1.2.2", advisories: ["GHSA-68fv-2mgg-jv7q"] },
  // WebSocket DoS (unrequested subprotocol, deflate error) and response
  // splitting through the retry interceptor.
  { pkg: "undici", min: "6.28.1", advisories: ["GHSA-rfgv-xxqx-mfg5", "GHSA-3wwx-pv8p-q78v", "GHSA-r53p-7pc4-xj5r"] },
  // TLS options dropped by Agent (certificate check bypassed); crash on a
  // renegotiated certificate or on too many content-encodings; unbounded
  // memory in the EventSource parser and in WebSocket PONG replies.
  {
    pkg: "undici",
    min: "6.29.1",
    advisories: [
      "GHSA-2m5v-pch6-74hx",
      "GHSA-qrxm-fqhp-jwvm",
      "GHSA-xjj6-f33q-929c",
      "GHSA-4qv8-2p9j-2685",
      "GHSA-9fm3-97px-rjf6",
    ],
  },
  // Quadratic linkify paths: a few hundred KB of markdown blocks the event loop.
  { pkg: "markdown-it", min: "14.3.1", advisories: ["GHSA-253c-mchw-3w2r"] },
  // Quadratic scan of one multi-line reference definition (any options — ours
  // too: 1.3 MB ran the server out of heap) and of unclosed inline HTML.
  { pkg: "markdown-it", min: "14.3.3", advisories: ["GHSA-gfr2-rv44-r23c", "GHSA-vfgh-jcmw-g37q"] },
  // Uncontrolled resource consumption. Old copies came pinned by the
  // provider packages (@ai-sdk/openai, deepseek, google), not by `ai`.
  { pkg: "@ai-sdk/provider-utils", min: "4.0.33", advisories: ["GHSA-866g-f22w-33x8"] },
  // Memory exhaustion: array, set and map elements were parsed before the
  // size bound was checked, so a huge array passed to .max(n) was walked whole.
  { pkg: "zod", min: "4.6.6", advisories: ["GHSA-mrhx-c7xc-m3w5"] },
  // Dev tooling below: never in the image, but it runs on CI and on our machines.
  // CPU DoS: maxTotalMergeKeys did not bound empty merge sources.
  { pkg: "js-yaml", min: "4.3.2", advisories: ["GHSA-2883-xcg3-v3hh"] },
  // Windows only (eslint spawns through it): command and argument injection
  // when a batch file is run through cmd.exe; then batch files missed when the
  // command is not a plain name or path.
  { pkg: "cross-spawn", min: "7.1.0", advisories: ["GHSA-ghv9-86vm-4v8m", "GHSA-m6qr-m48x-3xhh"] },
  { pkg: "cross-spawn", min: "7.1.1", advisories: ["GHSA-w3gc-668g-rf8f"] },
  // jsdom's WebSocket (the vitest environment): a peer flooding Ping frames
  // while not reading made it buffer automatic Pongs until out of memory.
  { pkg: "ws", min: "8.23.0", advisories: ["GHSA-37g9-w4hg-h9qr"] },
  // Arbitrary file read through a redirect mock path.
  { pkg: "vitest", min: "4.1.11", advisories: ["GHSA-82fw-gwwq-j7x9"] },
  { pkg: "@vitest/mocker", min: "4.1.11", advisories: ["GHSA-82fw-gwwq-j7x9"] },
  // Code injection through an unauthenticated mock registration; Windows
  // backslashes slipping past the redirect allowlist.
  { pkg: "vitest", min: "4.1.12", advisories: ["GHSA-qxg6-89mg-rqv8", "GHSA-xp26-3454-mjgp"] },
  { pkg: "@vitest/mocker", min: "4.1.12", advisories: ["GHSA-qxg6-89mg-rqv8", "GHSA-xp26-3454-mjgp"] },
  // Dev server: files outside server.fs.allow, cross-origin script through
  // custom middleware, and the bundled launch-editor (command execution).
  {
    pkg: "vite",
    min: "8.1.6",
    advisories: [
      "GHSA-587h-7wmj-h5pm",
      "GHSA-r825-w8mm-5pxw",
      "GHSA-698v-4r3x-3vcv",
      "GHSA-rq7h-c2jc-7f22",
      "GHSA-9jrq-w75r-8gcw",
    ],
  },
];

// Packages present on more than one major, each with its own patched release.
const MAJOR_FLOORS: { pkg: string; major: number; min: string; advisories: string[] }[] = [
  // Quadratic `{a},b}` rewrite — CPU DoS.
  { pkg: "brace-expansion", major: 1, min: "1.1.21", advisories: ["GHSA-q2hr-2g5m-vwhr"] },
  { pkg: "brace-expansion", major: 5, min: "5.0.12", advisories: ["GHSA-q2hr-2g5m-vwhr"] },
  // mergeAttributes(): an own `__proto__` key from JSON swapped the merged
  // object's prototype, so inherited onerror/src reached the DOM. The advisory
  // lists 3.30.4 only, but 2.27.3 carries the same fix (defineProperty).
  { pkg: "@tiptap/core", major: 2, min: "2.27.3", advisories: ["GHSA-cp6q-959q-f8rh"] },
];

// Advisories whose vulnerable range starts above zero, for packages we also
// keep below that start: no copy may sit between `from` and the fix.
const RANGE_FLOORS: { pkg: string; from: string; min: string; advisories: string[] }[] = [
  // minimatch 3.x (eslint's) predates both. CPU and memory DoS: at
  // optimizationLevel >= 2 each `**/..` doubled the pattern set.
  { pkg: "minimatch", from: "7.0.0", min: "11.0.1", advisories: ["GHSA-g3hv-75wg-m249"] },
  // escape() left a leading `!` or `#`, and `\` before braces, magic: the
  // "literal" pattern matched more or less than the text.
  { pkg: "minimatch", from: "7.4.0", min: "11.0.8", advisories: ["GHSA-c859-jr93-m5j4"] },
];

// Advisories patched on several release lines at once: every vulnerable
// range, copied as the advisory lists it ([from, fixed)), so a future bump
// onto another line cannot land on an unpatched release.
const VULNERABLE_RANGES: { pkg: string; ranges: [string, string][]; advisories: string[] }[] = [
  // Dev server: a crafted module id under __vite-browser-external: or
  // __vite-optional-peer-dep: is spliced into module code unescaped and then
  // eval'd — remote code execution.
  {
    pkg: "vite",
    ranges: [
      ["0.0.0", "1.5.1"],
      ["4.0.0", "6.4.6"],
      ["7.0.0", "7.3.8"],
      ["8.0.0", "8.1.7"],
      ["8.2.0", "8.2.5"],
      ["8.3.0", "8.3.7"],
    ],
    advisories: ["GHSA-p4f5-76q4-ffq7"],
  },
  // The vulnerable code of that advisory lives in Rolldown, which has no
  // advisory of its own. Fixed in the Rolldown releases whose notes carry
  // "escape module names in generated error stubs": 1.1.7, 1.2.17 (never
  // published to npm — 1.2.18 is the first there) and 1.3.1; 1.3.0 lacks it.
  {
    pkg: "rolldown",
    ranges: [
      ["0.0.0", "1.1.7"],
      ["1.2.0", "1.2.17"],
      ["1.3.0", "1.3.1"],
    ],
    advisories: ["GHSA-p4f5-76q4-ffq7"],
  },
];

const lock = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../package-lock.json"), "utf8"),
) as { packages: Record<string, { version?: string }> };

function parse(version: string): number[] {
  const core = version.split(/[-+]/)[0];
  return core.split(".").map((n) => Number(n));
}

function atLeast(version: string, min: string): boolean {
  const a = parse(version);
  const b = parse(min);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

function installed(pkg: string): { at: string; version: string }[] {
  return Object.entries(lock.packages)
    .filter(([at]) => at === `node_modules/${pkg}` || at.endsWith(`/node_modules/${pkg}`))
    .map(([at, meta]) => ({ at, version: meta.version ?? "" }));
}

describe("atLeast", () => {
  it("compares numerically, not as strings", () => {
    expect(atLeast("15.5.27", "15.5.27")).toBe(true);
    expect(atLeast("15.5.100", "15.5.27")).toBe(true);
    expect(atLeast("15.5.9", "15.5.27")).toBe(false);
    expect(atLeast("15.5.26", "15.5.27")).toBe(false);
    expect(atLeast("16.0.0", "15.5.27")).toBe(true);
  });
});

describe.each(MAJOR_FLOORS)("$pkg $major.x stays at or above $min ($advisories)", ({ pkg, major, min }) => {
  const onMajor = () => installed(pkg).filter(({ version }) => parse(version)[0] === major);

  it("is installed on this major at least once — otherwise this row checks nothing", () => {
    expect(onMajor().length).toBeGreaterThan(0);
  });

  it("has no copy on this major below the patched version", () => {
    expect(onMajor().filter(({ version }) => !atLeast(version, min))).toEqual([]);
  });
});

describe.each(RANGE_FLOORS)("$pkg from $from stays at or above $min ($advisories)", ({ pkg, from, min }) => {
  const inRange = () => installed(pkg).filter(({ version }) => atLeast(version, from));

  it("is installed at or above the range start at least once — otherwise this row checks nothing", () => {
    expect(inRange().length).toBeGreaterThan(0);
  });

  it("has no copy inside the vulnerable range", () => {
    expect(inRange().filter(({ version }) => !atLeast(version, min))).toEqual([]);
  });
});

describe.each(FLOORS)("$pkg stays at or above $min ($advisories)", ({ pkg, min }) => {
  it("is installed at least once — otherwise this row checks nothing", () => {
    expect(installed(pkg).length).toBeGreaterThan(0);
  });

  it("has no copy below the patched version", () => {
    const below = installed(pkg).filter(({ version }) => !atLeast(version, min));
    expect(below).toEqual([]);
  });
});

describe.each(VULNERABLE_RANGES)("$pkg is outside every vulnerable range ($advisories)", ({ pkg, ranges }) => {
  it("is installed at least once — otherwise this row checks nothing", () => {
    expect(installed(pkg).length).toBeGreaterThan(0);
  });

  it("has no copy inside a vulnerable range", () => {
    const hit = installed(pkg).filter(({ version }) =>
      ranges.some(([from, fixed]) => atLeast(version, from) && !atLeast(version, fixed)),
    );
    expect(hit).toEqual([]);
  });
});
