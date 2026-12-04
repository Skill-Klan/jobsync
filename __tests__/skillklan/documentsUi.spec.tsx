// Requirement — owner 2026-12-02 (D119–D126; stage 1 «Спершу створює ментор»):
//   · the «Документи» pages sit behind their own switch: off, they are not there
//     (404) and read nothing; on, they are — each "off" paired with an "on";
//   · a mentor sees each of their students with «Новий документ» and that
//     student's documents; a student sees their own; a list that could not be
//     loaded is said so (fail closed) — in Ukrainian;
//   · a mentor's «Новий документ» starts a document for exactly that student;
//   · stage 1b (D120): a student's «Новий документ» in «Мої документи» starts
//     their own, and says who will see it.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setTestLocale } from "../helpers/i18n";

const flags = vi.hoisted(() => ({ value: { documents: true } as Record<string, boolean> }));
const reads = vi.hoisted(() => ({ overview: vi.fn(), open: vi.fn(), viewer: vi.fn(async () => 1010) }));
const actions = vi.hoisted(() => ({ create: vi.fn(), createOwn: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("@/skillklan/featureFlags", () => ({ getFeatureFlags: vi.fn(async () => flags.value) }));
vi.mock("@/skillklan/mentorPlans", () => ({ viewerCabinetId: reads.viewer }));
vi.mock("@/skillklan/documents/list", () => ({ loadDocumentsOverview: reads.overview, loadTrash: vi.fn(async () => []) }));
vi.mock("@/skillklan/documents/session", () => ({ openDocument: reads.open }));
const deletable = vi.hoisted(() => vi.fn(async () => false));
vi.mock("@/skillklan/documents/access", () => ({ myStudents: vi.fn(async () => []), canDeleteDocument: deletable }));
vi.mock("@/actions/document.actions", () => ({
  createDocument: actions.create,
  createOwnDocument: actions.createOwn,
  renameDocument: vi.fn(),
}));
vi.mock("@/components/documents/DocumentEditor", () => ({
  default: (p: { canDelete?: boolean }) => <div data-testid="editor" data-can-delete={String(!!p.canDelete)} />,
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => router,
}));

import DocumentsPage from "@/app/dashboard/documents/page";
import DocumentPage from "@/app/dashboard/documents/[id]/page";
import DocumentsOverview from "@/components/documents/DocumentsOverview";

const when = new Date("2026-12-02T10:00:00Z");

beforeEach(() => {
  flags.value = { documents: true };
  reads.overview.mockReset();
  reads.open.mockReset();
  actions.create.mockReset();
  actions.createOwn.mockReset();
  router.push.mockReset();
  reads.overview.mockResolvedValue({ own: [], students: null });
  reads.open.mockResolvedValue({ ok: true, role: "student", title: "Вимоги", studentCabinetId: 1001, viewer: { name: "Анна", cabinetId: 1001, userId: "u" } });
});

describe("documents switch — the pages", () => {
  it("off → the list is not there (404) and reads nothing", async () => {
    flags.value = { documents: false };
    await expect(DocumentsPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(reads.overview).not.toHaveBeenCalled();
  });

  it("on → the list", async () => {
    render(await DocumentsPage());
    expect(reads.overview).toHaveBeenCalledWith(1010);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("a document the person may not open (or the switch off, or no such id) → 404, the editor not shown", async () => {
    reads.open.mockResolvedValue({ ok: false, status: 404 });
    await expect(DocumentPage({ params: Promise.resolve({ id: "x" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    // paired: allowed → the editor
    reads.open.mockResolvedValue({ ok: true, role: "student", title: "Вимоги", studentCabinetId: 1001, viewer: { name: "Анна", cabinetId: 1001, userId: "u" } });
    render(await DocumentPage({ params: Promise.resolve({ id: "x" }) }));
    expect(screen.getByTestId("editor")).toBeInTheDocument();
  });
});

describe("D160 — «Видалити» only for whoever may delete it", () => {
  it("the page asks canDeleteDocument for this viewer and passes its answer to the editor", async () => {
    deletable.mockResolvedValueOnce(true);
    const { unmount } = render(await DocumentPage({ params: Promise.resolve({ id: "x" }) }));
    expect(deletable).toHaveBeenLastCalledWith("x", 1001);
    expect(screen.getByTestId("editor").dataset.canDelete).toBe("true");
    unmount();
    deletable.mockResolvedValueOnce(false);
    render(await DocumentPage({ params: Promise.resolve({ id: "x" }) }));
    expect(screen.getByTestId("editor").dataset.canDelete).toBe("false");
  });
});

describe("the list, in Ukrainian", () => {
  beforeEach(() => setTestLocale("uk"));

  it("a mentor: each student with «Новий документ» and their documents", async () => {
    render(
      <DocumentsOverview
        overview={{
          own: [],
          students: [
            { userId: 1001, name: "Анна Коваль", documents: [{ id: "d1", title: "Вимоги до застосунку", kind: "text", updatedAt: when }] },
            { userId: 1002, name: "Богдан Мельник", documents: [] },
          ],
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Документи моїх студентів" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Новий документ" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Вимоги до застосунку/ })).toHaveAttribute("href", "/dashboard/documents/d1");
    expect(screen.getByText("Документів ще немає")).toBeInTheDocument();
    // a mentor with no documents of their own does not get an empty «Мої документи»
    expect(screen.queryByRole("heading", { name: "Мої документи" })).not.toBeInTheDocument();
  });

  it("«Новий документ» starts a document for exactly that student, then opens it", async () => {
    actions.create.mockResolvedValue({ success: true, data: { id: "new-doc" } });
    render(
      <DocumentsOverview
        overview={{
          own: [],
          students: [
            { userId: 1001, name: "Анна Коваль", documents: [] },
            { userId: 1002, name: "Богдан Мельник", documents: [] },
          ],
        }}
      />,
    );
    await userEvent.click(screen.getAllByRole("button", { name: "Новий документ" })[1]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Для студента: Богдан Мельник")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Назва"), "Глосарій");
    await userEvent.click(within(dialog).getByRole("button", { name: "Створити" }));
    // D154: the kind is said — a text unless «Схема BPMN» is chosen
    expect(actions.create).toHaveBeenCalledWith(1002, "Глосарій", "text");
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard/documents/new-doc"));
  });

  it("a student's «Новий документ» starts their own document, says who sees it, then opens it", async () => {
    actions.createOwn.mockResolvedValue({ success: true, data: { id: "own-doc" } });
    render(<DocumentsOverview overview={{ own: [], students: null }} />);
    await userEvent.click(screen.getByRole("button", { name: "Новий документ" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Документ бачитимете ви і ваші ментори.")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Назва"), "Мій BRD");
    await userEvent.click(within(dialog).getByRole("button", { name: "Створити" }));
    expect(actions.createOwn).toHaveBeenCalledWith("Мій BRD", "text");
    expect(actions.create).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard/documents/own-doc"));
  });

  it("a mentor whose list could not be loaded is told so; a student sees their own or the empty text", () => {
    const { unmount } = render(<DocumentsOverview overview={{ own: [], students: "failed" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Не вдалося завантажити список студентів");
    unmount();
    const { unmount: u2 } = render(<DocumentsOverview overview={{ own: [], students: null }} />);
    expect(screen.getByText(/Документів поки немає/)).toBeInTheDocument();
    u2();
    render(<DocumentsOverview overview={{ own: [{ id: "d2", title: "Мій BRD", kind: "text", updatedAt: when }], students: null }} />);
    expect(screen.getByRole("link", { name: /Мій BRD/ })).toHaveAttribute("href", "/dashboard/documents/d2");
  });
});
