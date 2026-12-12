// @vitest-environment node
// Requirement — product notes, 2026-11-02, and the updated study plans of
// 2026-11 (the school's sheets «Шаблон плану» and «ДЗ», Jira SKD-42/SKD-43): a
// plan template is a file in the repository, one per track, copied from the sheets:
//   · module → topic → subtopic → point; each topic may carry a material link;
//   · a topic's homework is a list of sub-tasks, each ticked on its own;
//   · a homework shared by several topics is written once, under the first topic;
//     the others only point to it;
//   · a topic with no homework (the mentor's résumé work, optional topics) has none;
//   · a template that breaks the shape is refused when the app starts, not when
//     a student opens it.
import fs from "fs";
import path from "path";
import { getPlanTemplate, PLAN_TRACKS, PlanNode, validatePlanTemplate } from "@/skillklan/plans/template";

function walk(nodes: PlanNode[], visit: (n: PlanNode, depth: number) => void, depth = 1): void {
  for (const n of nodes) {
    visit(n, depth);
    walk(n.children ?? [], visit, depth + 1);
  }
}

const java = getPlanTemplate("java")!;

describe("the Java template", () => {
  it("is the first of the tracks", () => {
    expect(PLAN_TRACKS).toEqual(["java", "javascript", "python", "manual"]);
    expect(java.track).toBe("java");
    expect(java.title).toBe("Java");
  });

  it("has the nine modules of the updated sheet in its order, GitHub Actions instead of Jenkins", () => {
    expect(java.children.map((m) => m.title.split(/[.:]/)[0])).toEqual([
      "Модуль 1", "Модуль 2", "Модуль 3", "Модуль 4", "Модуль 5", "Модуль 6", "Модуль 7", "Модуль 8", "Модуль 9",
    ]);
    expect(java.children.map((m) => m.title.split(/[.:]\s*/)[1].split(" (")[0])).toEqual([
      "Основи тестування + Java Basics",
      "Тест-дизайн та Java для QA",
      "Web-основи + UI Automation — Selenium + TestNG",
      "API Testing — Postman + RestAssured",
      "CI/CD — GitHub Actions та репортинг",
      "Основи баз даних",
      "Мобільне тестування + Charles",
      "AI для QA — від основ до агентів",
      "Підготовка резюме, легенди та тестові співбесіди",
    ]);
    const titles: string[] = [];
    walk(java.children, (n) => titles.push(n.title));
    expect(titles.filter((t) => /Jenkins|📱/.test(t))).toEqual([]);
  });

  it("has 39 topics, as the sheet: 4+4+6+3+3+5+4+6+4", () => {
    expect(java.children.map((m) => m.children!.length)).toEqual([4, 4, 6, 3, 3, 5, 4, 6, 4]);
  });

  it("writes each of ДЗ 1–30 once; every other mention is a pointer to a ДЗ written before it", () => {
    const written: number[] = [];
    const pointers: number[] = [];
    walk(java.children, (n) => {
      const num = Number(/^ДЗ (\d+)/.exec(n.title)?.[1]);
      if (n.kind === "homework") written.push(num);
      if (n.kind === "homework_ref") {
        expect(written).toContain(num);
        pointers.push(num);
      }
    });
    expect([...written].sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(pointers.sort()).toEqual([21, 21, 21, 21, 23]);
  });

  it("gives every homework at least one sub-task, and a link to the material on topics only", () => {
    walk(java.children, (n) => {
      if (n.kind === "homework") expect(n.children!.length).toBeGreaterThan(0);
      if (n.materialUrl) expect(n.kind).toBe("topic");
    });
  });

  it("takes the homework from the sheet «ДЗ»: ДЗ 1 has its five tasks, in the sheet's words", () => {
    let tasks: string[] = [];
    walk(java.children, (n) => n.title === "ДЗ 1" && (tasks = n.children!.map((c) => c.title)));
    expect(tasks).toHaveLength(5);
    expect(tasks[0]).toBe("1. SDLC: що це і навіщо; 6 етапів з прикладом дії тестувальника на кожному");
  });
});

// Requirement — the owner, 2026-11-03, and the updated sheets of 2026-11:
//   · every track numbers its modules 1, 2, 3 … in a row;
//   · a homework sub-task is numbered as in the sheet «ДЗ»;
//   · a homework is written once; the other mentions point to it, after it;
//   · a track holds nothing of another language: no Java tools in JavaScript or
//     Python, no Selenium or TestNG in JavaScript, no automation in Manual QA.
const ALL_TRACKS = ["java", "javascript", "python", "manual"] as const;
const tracks = Object.fromEntries(ALL_TRACKS.map((t) => [t, getPlanTemplate(t)!])) as Record<(typeof ALL_TRACKS)[number], NonNullable<ReturnType<typeof getPlanTemplate>>>;
const titlesOf = (t: { children: PlanNode[] }) => {
  const titles: string[] = [];
  walk(t.children, (n) => titles.push(n.title));
  return titles;
};
const homeworkNumbers = (t: { children: PlanNode[] }, kind: "homework" | "homework_ref") => {
  const out: number[] = [];
  walk(t.children, (n) => n.kind === kind && out.push(Number(/^ДЗ (\d+)/.exec(n.title)![1])));
  return out;
};

describe("every track", () => {
  it.each(ALL_TRACKS)("%s: the modules are numbered 1, 2, 3 … without a gap", (name) => {
    const numbers = tracks[name].children.map((m) => Number(/^Модуль (\d+)[.:]/.exec(m.title)?.[1]));
    expect(numbers).toEqual(tracks[name].children.map((_, i) => i + 1));
  });

  it.each(ALL_TRACKS)("%s: every sub-task starts with its number", (name) => {
    const odd: string[] = [];
    walk(tracks[name].children, (n) => {
      if (n.kind === "homework_task" && !/^\d+(\.\d+)*\.\s/.test(n.title)) odd.push(n.title);
    });
    expect(odd).toEqual([]);
  });

  it.each(ALL_TRACKS)("%s: a homework is written once; a pointer follows what it points to", (name) => {
    const written = homeworkNumbers(tracks[name], "homework");
    expect(new Set(written).size).toBe(written.length);
    for (const pointer of homeworkNumbers(tracks[name], "homework_ref")) expect(written).toContain(pointer);
  });

  it.each(ALL_TRACKS)("%s: no empty point or leftover «?» from the sheet", (name) => {
    expect(titlesOf(tracks[name]).filter((t) => t.trim() === "" || /\s\?$/.test(t))).toEqual([]);
  });
});

describe("the JavaScript track", () => {
  const js = tracks.javascript;

  it("is called JavaScript and has the nine modules in a row, mobile 7, AI 8, the résumé 9", () => {
    expect([js.track, js.title]).toEqual(["javascript", "JavaScript"]);
    expect(js.children).toHaveLength(9);
    expect(js.children.slice(-3).map((m) => m.title.split(/[.:]\s*/)[1].split(" (")[0])).toEqual([
      "Мобільне тестування + Charles",
      "AI для QA — від основ до агентів",
      "Підготовка резюме, легенди та тестові співбесіди",
    ]);
  });

  it("writes ДЗ 1–30 once each, with the same pointers as Java", () => {
    expect(homeworkNumbers(js, "homework").sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(homeworkNumbers(js, "homework_ref").sort()).toEqual([21, 21, 21, 21, 23]);
  });

  it("teaches Playwright where Java had Selenium and TestNG, and has nothing of Java", () => {
    const all = titlesOf(js).join("\n");
    expect(all).not.toMatch(/\bJava\b|TestNG|Maven|PageFactory|RestAssured|HashSet|HashMap|ArrayList|JDK|IntelliJ|DataProvider|Selenium|ChromeDriver|@Test|SoftAssert/);
    expect(all).toMatch(/Playwright/);
  });
});

describe("the Python track", () => {
  const py = tracks.python;

  it("is called Python and has the nine modules in a row", () => {
    expect([py.track, py.title]).toEqual(["python", "Python"]);
    expect(py.children).toHaveLength(9);
  });

  it("writes ДЗ 1–30 once each, with the same pointers as Java", () => {
    expect(homeworkNumbers(py, "homework").sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(homeworkNumbers(py, "homework_ref").sort()).toEqual([21, 21, 21, 21, 23]);
  });

  it("has nothing of Java left: its tools, its classes, its collections", () => {
    const all = titlesOf(py).join("\n");
    expect(all).not.toMatch(/\bJava\b|TestNG|Maven|pom\.xml|PageFactory|RestAssured|HashSet|HashMap|ArrayList|JDK|IntelliJ|DataProvider|@Test|@BeforeMethod|SoftAssert|InvalidPriceException/);
  });
});

describe("the Manual QA track", () => {
  const manual = tracks.manual;

  it("is called Manual QA and has the eight modules of the updated sheet in a row", () => {
    expect([manual.track, manual.title]).toEqual(["manual", "Manual QA"]);
    expect(manual.children.map((m) => m.title.split(/[.:]/)[0])).toEqual([
      "Модуль 1", "Модуль 2", "Модуль 3", "Модуль 4", "Модуль 5", "Модуль 6", "Модуль 7", "Модуль 8",
    ]);
    expect(manual.children.map((m) => m.children!.length)).toEqual([3, 2, 1, 5, 5, 3, 6, 4]);
  });

  it("has ДЗ 1–19 once each, and four pointers to ДЗ 10", () => {
    expect(homeworkNumbers(manual, "homework").sort((a, b) => a - b)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    expect(homeworkNumbers(manual, "homework_ref")).toEqual([10, 10, 10, 10]);
  });

  it("has no automation among its topics", () => {
    const all = titlesOf(manual).join("\n");
    expect(all).not.toMatch(/автоматизован|RestAssured|Selenium|TestNG|Playwright|Appium|\bJava\b|Maven/i);
  });

  it("keeps the material links of the sheet on its topics", () => {
    const links: string[] = [];
    walk(manual.children, (n) => n.materialUrl && links.push(n.materialUrl));
    expect(links.length).toBeGreaterThanOrEqual(15);
    expect(links.every((l) => l.startsWith("https://docs.skillklan.com.ua/"))).toBe(true);
  });
});

describe("the template shape rule", () => {
  const ok = () => ({
    track: "go",
    title: "Go",
    children: [
      {
        kind: "module",
        title: "M",
        children: [
          {
            kind: "topic",
            title: "T",
            key: "t",
            materialUrl: "https://docs.example.test/t",
            children: [
              { kind: "group", title: "G", children: [{ kind: "item", title: "P" }] },
              { kind: "homework", title: "ДЗ 1", children: [{ kind: "homework_task", title: "1. Do" }] },
            ],
          },
        ],
      },
    ],
  });
  const topic = (t: ReturnType<typeof ok>) => t.children[0].children[0] as Record<string, unknown> & { children: Record<string, unknown>[] };

  it("accepts a well-formed template", () => {
    expect(validatePlanTemplate(ok()).track).toBe("go");
  });

  it.each([
    ["an unknown kind", (t: ReturnType<typeof ok>) => (topic(t).children[0].kind = "chapter"), /unknown kind/],
    ["a topic directly under the root", (t: ReturnType<typeof ok>) => (t.children[0].kind = "topic"), /topic cannot be under root/],
    ["a point under a module", (t: ReturnType<typeof ok>) => t.children[0].children.push({ kind: "item", title: "x" } as never), /item cannot be under module/],
    ["a group inside a group", (t: ReturnType<typeof ok>) => (topic(t).children[0].children as unknown[]).push({ kind: "group", title: "x", children: [] }), /group cannot be under group/],
    ["an empty title", (t: ReturnType<typeof ok>) => (topic(t).title = "  "), /empty title/],
    ["a material link on a module", (t: ReturnType<typeof ok>) => ((t.children[0] as Record<string, unknown>).materialUrl = "https://x.test"), /only a topic/],
    ["a material link that is not a URL", (t: ReturnType<typeof ok>) => (topic(t).materialUrl = "❌ матеріал відсутній"), /not an http/],
    ["a point with parts", (t: ReturnType<typeof ok>) => ((topic(t).children[0].children as Record<string, unknown>[])[0].children = [{ kind: "item", title: "x" }]), /item has no parts/],
    ["an empty homework", (t: ReturnType<typeof ok>) => (topic(t).children[1].children = []), /homework is empty/],
    ["a track that is not a slug", (t: ReturnType<typeof ok>) => (t.track = "Java 8"), /not a lowercase slug/],
  ])("refuses %s", (_name, break_, message) => {
    const t = ok();
    break_(t);
    expect(() => validatePlanTemplate(t)).toThrow(message);
  });

  it("refuses a template with no modules", () => {
    expect(() => validatePlanTemplate({ track: "go", title: "Go", children: [] })).toThrow(/no modules/);
    expect(() => validatePlanTemplate(null)).toThrow(/not an object/);
  });
});

describe("looking a template up", () => {
  it("finds a track and nothing else, object keys included", () => {
    expect(getPlanTemplate("java")).not.toBeNull();
    expect(getPlanTemplate("go")).toBeNull();
    expect(getPlanTemplate("constructor")).toBeNull();
    expect(getPlanTemplate("__proto__")).toBeNull();
  });
});

// Requirement — owner 2026-12-10, D192–D200 (a test after every closed topic; the
// question bank hangs on the topic): every topic of a template carries a stable key:
//   · lowercase words joined by «-», unique in its track;
//   · only a topic has one;
//   · a key once issued is never changed or reused — the bank and the students' test
//     history point at it, so the list below is the contract, not a snapshot;
//   · a subject that does not depend on the language (SDLC, SQL, AI, the résumé) shares
//     its key across tracks; a topic taught in the track's language or tool (OOP,
//     Selenium / Playwright, TestNG / PyTest, Page Object, API automation, reporting,
//     mobile automation) has a key of its track, «java-oop», so a Python student never
//     gets a Java question by a shared key;
//   · every key ever issued (the register in the 2026-12-10 migration) stays in its
//     track's template.
const topicKeys = (t: { children: PlanNode[] }) => t.children.flatMap((m) => m.children!.map((c) => c.key));

describe("topic keys", () => {
  it.each(ALL_TRACKS)("%s: every topic has a key of lowercase words, none twice; nothing else has one", (name) => {
    const keys = topicKeys(tracks[name]);
    expect(keys.every((k) => typeof k === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(k))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    walk(tracks[name].children, (n) => {
      if (n.kind !== "topic") expect(n.key).toBeUndefined();
    });
  });

  it("the Manual QA keys, in plan order — the bank's contract", () => {
    expect(topicKeys(tracks.manual)).toEqual([
      "sdlc-stlc-agile", "test-cases-bugs-checklists", "testing-types-reporting",
      "test-design-techniques", "test-documentation",
      "web-basics",
      "api-intro", "api-postman", "api-swagger-test-design", "api-mocking", "message-brokers-kafka",
      "db-basics", "sql-select-insert", "sql-update-delete", "sql-filtering", "sql-aggregation",
      "mobile-basics", "mobile-tools", "charles-proxy",
      "ai-llm-basics", "ai-prompting", "ai-in-qa", "ai-agents-mcp", "ai-skills-subagents", "ai-safety-ethics",
      "career-resume", "career-legend", "career-mock-interviews", "career-linkedin-djinni",
    ]);
  });

  it("the automation tracks: as many keys as topics (39, 42, 42), the shared start the same as Manual QA", () => {
    expect([tracks.java, tracks.javascript, tracks.python].map((t) => topicKeys(t).length)).toEqual([39, 42, 42]);
    for (const t of [tracks.java, tracks.javascript, tracks.python]) {
      expect(topicKeys(t).slice(0, 2)).toEqual(["sdlc-stlc-agile", "test-cases-bugs-checklists"]);
    }
  });

  it("a topic in the track's language or tool has a key of its track; no such key is shared", () => {
    const own = ["syntax", "scripting", "oop", "collections", "ui-driver-locators", "test-framework", "page-object-model",
      "ui-stability", "ui-mini-project", "api-automation", "test-reporting", "mobile-automation"];
    for (const name of ["java", "javascript", "python"] as const) {
      expect(topicKeys(tracks[name]).filter((k) => k!.startsWith(`${name}-`)).sort()).toEqual(own.map((o) => `${name}-${o}`).sort());
    }
    // none of the language-free subjects carries a track: they are shared
    expect(topicKeys(tracks.manual).filter((k) => /^(java|javascript|python|manual)-/.test(k!))).toEqual([]);
    const shared = (a: string[], b: string[]) => a.filter((k) => b.includes(k));
    const [j, js, py] = [tracks.java, tracks.javascript, tracks.python].map((t) => topicKeys(t) as string[]);
    expect(shared(j, js).filter((k) => /^(java|javascript|python)-/.test(k))).toEqual([]);
    expect(shared(js, py).filter((k) => /^(java|javascript|python)-/.test(k))).toEqual([]);
  });

  it("every key ever issued stays in its track's template (the register in the 2026-12-10 migration)", () => {
    const sql = fs.readFileSync(path.resolve(__dirname, "../../prisma/migrations/20261210200000_plan_topic_keys/migration.sql"), "utf8");
    const issued = [...sql.matchAll(/^\('(java|javascript|python|manual)', '(?:[^']|'')*', '(?:[^']|'')*', '([a-z0-9-]+)'\)[,;]$/gm)].map((m) => [m[1] as (typeof ALL_TRACKS)[number], m[2]] as const);
    expect(issued).toHaveLength(29 + 39 + 42 + 42);
    for (const [track, key] of issued) expect(topicKeys(tracks[track])).toContain(key);
  });

  const topic = (extra: Record<string, unknown>) => ({
    track: "t",
    title: "T",
    children: [{ kind: "module", title: "M", children: [{ kind: "topic", title: "Тема", children: [{ kind: "item", title: "п" }], ...extra }] }],
  });

  it("a template whose topic has no key, a bad key or a key used twice is refused", () => {
    expect(() => validatePlanTemplate(topic({}))).toThrow(/needs a key/);
    expect(() => validatePlanTemplate(topic({ key: "SDLC" }))).toThrow(/needs a key/);
    expect(() => validatePlanTemplate(topic({ key: "тема" }))).toThrow(/needs a key/);
    expect(() => validatePlanTemplate(topic({ key: "a--b" }))).toThrow(/needs a key/);
    const twice = topic({ key: "same" });
    twice.children[0].children.push({ kind: "topic", title: "Друга", key: "same", children: [{ kind: "item", title: "п" }] } as never);
    expect(() => validatePlanTemplate(twice)).toThrow(/used twice/);
    expect(() => validatePlanTemplate(topic({ key: "fine-1" }))).not.toThrow();
  });

  it("a key on anything but a topic is refused", () => {
    const t = topic({ key: "ok" });
    (t.children[0] as Record<string, unknown>).key = "module-key";
    expect(() => validatePlanTemplate(t)).toThrow(/only a topic has a key/);
  });
});
