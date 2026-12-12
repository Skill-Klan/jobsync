// Upstream's MCP server (personal access tokens, MCP_ENABLED, its settings
// section) was cut out in D7a. D189 (owner 2026-12-10) brings MCP back in
// another form: the student's own Claude connects over OAuth to /api/mcp, and
// the code lives in src/skillklan/claude. These tests pin both down — the old
// one stays gone, and the new one does not spread: the SDK only there, only
// /api/mcp and /api/oauth outside the session middleware.
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import path from "path";
import { render, screen } from "@testing-library/react";
import SettingsSidebar from "@/components/settings/SettingsSidebar";
import DataSettings from "@/components/settings/DataSettings";
import { APP_CONSTANTS } from "@/lib/constants";
import { config as middlewareConfig } from "@/middleware";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";

vi.mock("@/lib/toast", () => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// Assembled from parts so this file never matches its own scan if the scan
// is ever widened to __tests__.
const SDK = ["@modelcontextprotocol", "sdk"].join("/");
const FORBIDDEN_IMPORTS = [
  ["@/lib", "mcp"].join("/"),
  ["@/models", "mcp.schema"].join("/"),
  ["mcpToken", "actions"].join("."),
  ["Mcp", "AccessSettings"].join(""),
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe("MCP: the old server stays removed (D7a), the student's Claude stays in its place (D189)", () => {
  it("has no upstream MCP library; the endpoint is /api/mcp", () => {
    expect(existsSync(path.join(SRC, "lib/mcp"))).toBe(false);
    expect(existsSync(path.join(SRC, "app/api/mcp/route.ts"))).toBe(true);
  });

  // Claude has no session cookie: /api/mcp and the OAuth endpoints check its
  // token themselves. Everything else under /api stays behind the session —
  // including names that only start the same way.
  it("lets only /api/auth, /api/mcp and /api/oauth/* skip the session middleware", () => {
    // Next's own matching (path-to-regexp), not a hand-made RegExp.
    const covers = (p: string) =>
      unstable_doesMiddlewareMatch({ config: middlewareConfig, url: `http://localhost${p}` });
    expect(covers("/dashboard/settings")).toBe(true);
    expect(covers("/oauth/authorize")).toBe(false);
    expect(covers("/api/mcp")).toBe(false);
    expect(covers("/api/oauth/token")).toBe(false);
    expect(covers("/api/oauth/register")).toBe(false);
    expect(covers("/api/auth/session")).toBe(false);
    expect(covers("/api/profile/resume")).toBe(true);
    expect(covers("/api/mcp-tokens")).toBe(true);
    expect(covers("/api/mcpx")).toBe(true);
    expect(covers("/api/oauthx")).toBe(true);
  });

  it("depends on the MCP SDK at runtime", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.dependencies?.[SDK]).toBeDefined();
    expect(pkg.devDependencies?.[SDK]).toBeUndefined();
  });

  it("imports the SDK only in src/skillklan/claude and /api/mcp", () => {
    const files = walk(SRC);
    expect(files).toContain(path.join(SRC, "skillklan/claude/mcpServer.ts"));
    const allowed = [path.join(SRC, "skillklan/claude") + path.sep, path.join(SRC, "app/api/mcp") + path.sep];
    const hits = files
      .filter((f) => readFileSync(f, "utf8").includes(SDK))
      .filter((f) => !allowed.some((dir) => f.startsWith(dir)))
      .map((f) => path.relative(ROOT, f));
    expect(hits).toEqual([]);
  });

  it("has no source file importing the removed MCP modules", () => {
    const files = walk(SRC);
    // Anchor: the walk really reached the module that used to import the
    // MCP schema, so an empty or wrong walk cannot pass as "no hits".
    expect(files).toContain(path.join(SRC, "models/agent.schema.ts"));
    const hits = files.flatMap((f) => {
      const text = readFileSync(f, "utf8");
      return FORBIDDEN_IMPORTS.filter((s) => text.includes(s)).map(
        (s) => `${path.relative(ROOT, f)}: ${s}`,
      );
    });
    expect(hits).toEqual([]);
  });

  it("keeps no MCP_* settings in APP_CONSTANTS", () => {
    expect(Object.keys(APP_CONSTANTS).filter((k) => k.startsWith("MCP_"))).toEqual([]);
  });

  it("offers no MCP_ENABLED switch in the example env or the image smoke test", () => {
    expect(read(".env.example")).not.toMatch(/MCP_ENABLED/);
    expect(read("skillklan/tests/image-smoke.sh")).not.toMatch(/MCP_ENABLED/);
  });

  it("shows no MCP Access section in settings", () => {
    render(<SettingsSidebar activeSection="ai-provider" onSectionChange={() => {}} />);
    expect(screen.getByRole("button", { name: "AI Provider" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mcp/i })).toBeNull();
  });

  it("does not mention MCP tokens on the data settings page", () => {
    const { container } = render(<DataSettings />);
    expect(container.textContent).toMatch(/no API keys/i);
    expect(container.textContent).not.toMatch(/MCP/);
  });
});
