// Requirement — SkillKlan rules §5.1: no own sign-up and no passwords.
//   · the dev flag turns password sign-in on only outside a production build;
//   · /signin without the flag sends people to the cabinet and, after a failed
//     cabinet sign-in, says so — no password field anywhere;
//   · D217 (owner 2026-12-21, «А + В»): no session → straight on to the
//     cabinet's /job (no click); it stays put after a failed sign-in (no loop)
//     and after signing out (or the cabinet would sign the person back in);
//   · /signup without the flag is a 404.
import { render, screen } from "@testing-library/react";

const redirect = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
);
const jar = vi.hoisted(() => ({ signedOut: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "sk_signed_out" && jar.signedOut ? { value: jar.signedOut } : undefined) }),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/auth/AuthCard", () => ({
  default: ({ mode }: { mode: string }) => <div data-testid="password-auth-card">{mode}</div>,
}));

import { isDevPasswordLoginEnabled } from "@/skillklan/devPasswordLogin";
import Signin from "@/app/(auth)/signin/page";
import Signup from "@/app/(auth)/signup/page";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("isDevPasswordLoginEnabled", () => {
  it.each([
    ["no flag", undefined, "test", false],
    ["flag in development", "1", "development", true],
    ["flag in test", "1", "test", true],
    ["flag in a production build", "1", "production", false],
    ["a stray flag value", "true", "development", false],
  ])("%s → %s", (_label, flag, nodeEnv, expected) => {
    process.env = { ...ORIGINAL_ENV, NODE_ENV: nodeEnv as "development" | "production" | "test" };
    if (flag === undefined) delete process.env.JOBSYNC_DEV_PASSWORD_LOGIN;
    else process.env.JOBSYNC_DEV_PASSWORD_LOGIN = flag;
    expect(isDevPasswordLoginEnabled()).toBe(expected);
  });
});

describe("/signin", () => {
  beforeEach(() => {
    redirect.mockClear();
  });

  it("no session — straight on to the cabinet's /job, nothing to click", async () => {
    delete process.env.JOBSYNC_DEV_PASSWORD_LOGIN;
    process.env.CABINET_URL = "https://app.example.invalid";
    await expect(Signin({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("https://app.example.invalid/job");
  });

  it.each([
    ["a failed cabinet sign-in", { error: "cabinet" }],
    ["any other sign-in error", { error: "Configuration" }],
  ])("after %s — stays here, says so, «Sign in» to try again; no hop (no loop)", async (_label, params) => {
    delete process.env.JOBSYNC_DEV_PASSWORD_LOGIN;
    process.env.CABINET_URL = "https://app.example.invalid";
    const { container } = render(await Signin({ searchParams: Promise.resolve(params) }));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/did not go through/i);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "https://app.example.invalid/job");
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the cabinet" })).toBeNull();
    expect(screen.queryByTestId("password-auth-card")).toBeNull();
  });

  it("right after signing out — stays here and says so, no hop back in", async () => {
    delete process.env.JOBSYNC_DEV_PASSWORD_LOGIN;
    process.env.CABINET_URL = "https://app.example.invalid";
    render(await Signin({ searchParams: Promise.resolve({ signedout: "1" }) }));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(/signed out/i);
    expect(screen.getByRole("heading", { name: /sign in to skillklan job/i })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    // Code review: «Sign in» comes straight back here, so the cabinet itself has its own way.
    expect(screen.getByRole("link", { name: "Open the cabinet" })).toHaveAttribute("href", "https://app.example.invalid/");
  });

  // Code review 2026-10-18: one reader of CABINET_URL for every link to the cabinet (cabinetLink) —
  // not an http(s) address is no link and no hop here either, the same as in the menu.
  // Architecture review: the stop outlives the address — a new visit, another tab or «Back» after signing out
  // must not hop through a still signed-in cabinet (a shared computer would let the next person in).
  it("the signed-out cookie keeps the page put on a later plain visit", async () => {
    jar.signedOut = "1";
    try {
      render(await Signin({ searchParams: Promise.resolve({}) }));
      expect(redirect).not.toHaveBeenCalled();
      expect(screen.getByRole("status")).toHaveTextContent(/signed out/i);
    } finally {
      jar.signedOut = undefined;
    }
  });

  it.each([["javascript:alert(1)"], ["app.example.invalid"]])("CABINET_URL %j → no hop and no link, the rest is there", async (raw) => {
    delete process.env.JOBSYNC_DEV_PASSWORD_LOGIN;
    process.env.CABINET_URL = raw;
    render(await Signin({ searchParams: Promise.resolve({}) }));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: /sign in to skillklan job/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    delete process.env.CABINET_URL;
  });

  it("with the dev flag — the upstream password form", async () => {
    process.env.JOBSYNC_DEV_PASSWORD_LOGIN = "1";
    render(await Signin({ searchParams: Promise.resolve({}) }));
    expect(screen.getByTestId("password-auth-card")).toHaveTextContent("signin");
  });
});

describe("/signup", () => {
  it("without the flag — 404", () => {
    delete process.env.JOBSYNC_DEV_PASSWORD_LOGIN;
    expect(() => Signup()).toThrow("NEXT_NOT_FOUND");
  });

  it("with the dev flag — the upstream sign-up form", () => {
    process.env.JOBSYNC_DEV_PASSWORD_LOGIN = "1";
    render(Signup());
    expect(screen.getByTestId("password-auth-card")).toHaveTextContent("signup");
  });
});
