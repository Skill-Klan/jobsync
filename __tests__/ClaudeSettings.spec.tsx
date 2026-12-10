// Requirement — Settings → «Claude» (owner 2026-12-10, D189; the layout the
// owner approved): how to add SkillKlan Job to Claude, the connector address
// to copy, what Claude may do and that it deletes nothing, and the student's
// connections with «Відʼєднати». The section is there only while the `claude`
// switch is on.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "./helpers/i18n";
import ClaudeSettings from "@/components/settings/ClaudeSettings";
import SettingsView from "@/components/settings/SettingsView";
import { FeaturesProvider } from "@/context/FeaturesContext";
import { ALL_FEATURES_ON } from "@/skillklan/features";
import { disconnectClaude, listClaudeConnections } from "@/actions/claude.actions";
import { toastError, toastSuccess } from "@/lib/toast";

vi.mock("@/actions/claude.actions", () => ({
  listClaudeConnections: vi.fn(),
  disconnectClaude: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toastSuccess: vi.fn(), toastError: vi.fn() }));
// The other sections have their own tests; here only which ones are offered.
vi.mock("@/components/settings/AiSettings", () => ({ default: () => null }));

const ADDRESS = "https://jobs.skillklan.com.ua/api/mcp";
const CONNECTION = {
  id: "g1",
  name: "Claude",
  // Local times, so the expected text holds in any time zone (CI runs in UTC).
  createdAt: new Date(2026, 11, 10, 12, 0).toISOString(),
  lastUsedAt: new Date(2026, 11, 10, 14, 20).toISOString(),
};

beforeEach(() => {
  setTestLocale("uk");
  vi.mocked(listClaudeConnections).mockResolvedValue({ ok: true, connections: [CONNECTION] });
  vi.mocked(disconnectClaude).mockResolvedValue({ ok: true });
});

describe("Settings → «Claude»", () => {
  it("explains how to connect, gives the address to copy and says what Claude may and may not do", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<ClaudeSettings address={ADDRESS} />);

    expect(screen.getByText("Працюйте з Job через свій Claude")).toBeInTheDocument();
    expect(screen.getByText(/Settings → Connectors → «Add custom connector»/)).toBeInTheDocument();
    expect(screen.getByLabelText("Адреса конектора")).toHaveValue(ADDRESS);
    await user.click(screen.getByRole("button", { name: "Скопіювати" }));
    expect(writeText).toHaveBeenCalledWith(ADDRESS);
    expect(toastSuccess).toHaveBeenCalledWith("Адресу скопійовано");

    for (const text of ["Додавати вакансії", "Змінювати статус вакансії", "Дописувати нотатки до вакансії", "Видаляти нічого не зможе"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("lists the connection with when it was made and last used; «Відʼєднати» asks first, then removes it", async () => {
    const user = userEvent.setup();
    render(<ClaudeSettings address={ADDRESS} />);
    const item = (await screen.findByText("Claude", { selector: "span.font-medium" })).closest("li")!;
    expect(item).toHaveTextContent("підключено 10 груд. 2026, 12:00");
    expect(item).toHaveTextContent("востаннє користувалися 10 груд. 2026, 14:20");

    await user.click(within(item).getByRole("button", { name: "Відʼєднати" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Відʼєднати Claude?");
    await user.click(within(dialog).getByRole("button", { name: "Скасувати" }));
    expect(disconnectClaude).not.toHaveBeenCalled();

    await user.click(within(item).getByRole("button", { name: "Відʼєднати" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Відʼєднати" }));
    expect(disconnectClaude).toHaveBeenCalledWith("g1");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Відʼєднати" })).toBeNull());
    expect(toastSuccess).toHaveBeenCalledWith("Claude відʼєднано");
  });

  it("a failed «Відʼєднати» keeps the connection and says so", async () => {
    vi.mocked(disconnectClaude).mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    render(<ClaudeSettings address={ADDRESS} />);
    await user.click(await screen.findByRole("button", { name: "Відʼєднати" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Відʼєднати" }));
    expect(toastError).toHaveBeenCalledWith("Не вдалося відʼєднати. Спробуйте ще раз.");
    expect(screen.getByRole("button", { name: "Відʼєднати" })).toBeInTheDocument();
  });

  it("loading is announced; a failed load offers «Спробувати ще раз»", async () => {
    vi.mocked(listClaudeConnections).mockResolvedValueOnce({ ok: false });
    const user = userEvent.setup();
    render(<ClaudeSettings address={ADDRESS} />);
    expect(screen.getByRole("status")).toHaveTextContent("Завантаження…");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не вдалося завантажити підключення.");
    await user.click(screen.getByRole("button", { name: "Спробувати ще раз" }));
    expect(await screen.findByRole("button", { name: "Відʼєднати" })).toBeInTheDocument();
  });

  it("no address from the server: says so instead of an empty field", () => {
    render(<ClaudeSettings address={null} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Адреса тимчасово недоступна");
    expect(screen.queryByLabelText("Адреса конектора")).toBeNull();
  });

  it("no connections yet: says where it will appear", async () => {
    vi.mocked(listClaudeConnections).mockResolvedValue({ ok: true, connections: [] });
    render(<ClaudeSettings address={ADDRESS} />);
    expect(await screen.findByText(/Ще не підключено/)).toBeInTheDocument();
  });
});

describe("the section follows the `claude` switch", () => {
  it.each([
    [true, true],
    [false, false],
  ])("switch %s → section shown: %s", (on, shown) => {
    render(
      <FeaturesProvider value={{ ...ALL_FEATURES_ON, claude: on }}>
        <SettingsView features={null} claudeAddress={ADDRESS} />
      </FeaturesProvider>,
    );
    expect(screen.queryByRole("button", { name: "Claude" }) !== null).toBe(shown);
  });
});
