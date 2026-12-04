// Requirement — owner 2026-12-04, D160–D162, in Ukrainian:
//   · «Видалити» is there only for whoever may delete the document — its creator,
//     and for a homework's document only while it was never handed in (the page
//     decides, see canDeleteDocument); nobody else sees it;
//   · it asks first, and says the document can be restored from «Кошик» for 30 days;
//     confirmed — deleted, back to the list; refused — said why, nothing changes;
//     cancelled — nothing is deleted;
//   · «Кошик» on the «Документи» page lists what the person deleted, when, and when
//     it is gone for good, with «Відновити»; an empty trash shows nothing.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

const actions = vi.hoisted(() => ({ del: vi.fn(), restore: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const toasts = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/actions/document.actions", () => ({
  createDocument: vi.fn(),
  createOwnDocument: vi.fn(),
  renameDocument: vi.fn(),
  deleteDocument: actions.del,
  restoreDocument: actions.restore,
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/toast", () => toasts);

import DeleteDocumentButton from "@/components/documents/DeleteDocumentButton";
import DocumentsOverview from "@/components/documents/DocumentsOverview";

beforeEach(() => {
  setTestLocale("uk");
  actions.del.mockReset().mockResolvedValue({ success: true });
  actions.restore.mockReset().mockResolvedValue({ success: true });
  router.push.mockReset();
  router.refresh.mockReset();
  toasts.toastError.mockReset();
});

describe("D160–D161 — «Видалити»", () => {
  it("asks first and says it can be restored for 30 days; confirmed — deleted, back to the list", async () => {
    const u = userEvent.setup();
    render(<DeleteDocumentButton id="d1" />);
    await u.click(screen.getByRole("button", { name: "Видалити" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Видалити документ?")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("30 днів");
    expect(dialog).toHaveTextContent("Кошика");
    expect(actions.del).not.toHaveBeenCalled();
    await u.click(within(dialog).getByRole("button", { name: "Видалити" }));
    expect(actions.del).toHaveBeenCalledWith("d1");
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard/documents"));
  });

  it("cancelled — nothing is deleted", async () => {
    const u = userEvent.setup();
    render(<DeleteDocumentButton id="d1" />);
    await u.click(screen.getByRole("button", { name: "Видалити" }));
    await u.click(screen.getByRole("button", { name: "Скасувати" }));
    expect(actions.del).not.toHaveBeenCalled();
  });

  it("refused — says why and stays", async () => {
    actions.del.mockResolvedValue({ success: false, message: "Документ ДЗ уже здано на перевірку — видалити його не можна." });
    const u = userEvent.setup();
    render(<DeleteDocumentButton id="d1" />);
    await u.click(screen.getByRole("button", { name: "Видалити" }));
    await u.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Видалити" }));
    await vi.waitFor(() => expect(toasts.toastError).toHaveBeenCalledWith("Документ ДЗ уже здано на перевірку — видалити його не можна."));
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("D161 — «Кошик»", () => {
  const when = new Date("2026-12-04T10:00:00Z");
  const gone = new Date("2027-01-03T10:00:00Z");

  it("lists what the person deleted — when, and when it is gone for good — with «Відновити»", async () => {
    const u = userEvent.setup();
    render(
      <DocumentsOverview
        overview={{ own: [], students: null }}
        trash={[{ id: "d9", title: "Старий BRD", kind: "text", deletedAt: when, goneAt: gone }]}
      />,
    );
    const trash = screen.getByRole("region", { name: "Кошик" });
    expect(within(trash).getByText("Старий BRD")).toBeInTheDocument();
    expect(trash).toHaveTextContent("Видалено 4 груд. 2026");
    expect(trash).toHaveTextContent("зникне 3 січ. 2027");
    await u.click(within(trash).getByRole("button", { name: "Відновити" }));
    expect(actions.restore).toHaveBeenCalledWith("d9");
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("an empty trash shows nothing (paired: with something in it — the section, above)", () => {
    render(<DocumentsOverview overview={{ own: [], students: null }} trash={[]} />);
    expect(screen.queryByRole("region", { name: "Кошик" })).not.toBeInTheDocument();
  });
});
