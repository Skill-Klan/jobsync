// Requirement — retro review of the resume template gallery (R3): a preview
// that could not be drawn offers "Try again"; once pressed, the pane says a new
// preview is on its way (spinner, "Generating preview…") rather than still
// saying it is unavailable while the retry runs. The heading over the pages is
// a real heading, so it can be found by screen-reader heading navigation.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// pdf.js itself: this test is about a PDF that was generated but could not be
// drawn — the drawing step fails, not the generation.
const getDocumentProxy = vi.fn(async (_bytes: Uint8Array) => {
  throw new Error("cannot draw");
});
vi.mock("unpdf", () => ({ getDocumentProxy: (b: Uint8Array) => getDocumentProxy(b) }));

import { PdfPreviewPane } from "@/components/pdf-export/PdfPreviewPane";

// The pane only draws once it has a size; give every observed box one.
const RealResizeObserver = global.ResizeObserver;
beforeAll(() => {
  global.ResizeObserver = class {
    constructor(private cb: ResizeObserverCallback) {}
    observe(target: Element) {
      this.cb(
        [{ target, contentRect: { width: 600, height: 800 } } as unknown as ResizeObserverEntry],
        this as unknown as ResizeObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterAll(() => {
  global.ResizeObserver = RealResizeObserver;
});

// jsdom's Blob has no arrayBuffer(); the pane reads the bytes through it.
const pdfBlob = (text: string) =>
  Object.assign(new Blob([text], { type: "application/pdf" }), {
    arrayBuffer: async () => new TextEncoder().encode(text).buffer,
  });
const pdf = pdfBlob("%PDF-1.7");

function pane(props: Partial<Parameters<typeof PdfPreviewPane>[0]> = {}) {
  return (
    <PdfPreviewPane
      blob={pdf}
      isGenerating={false}
      hasError={false}
      canExport
      previewLabel="Template Harvard on the sample resume"
      emptyMessage="empty"
      {...props}
    />
  );
}

describe("PdfPreviewPane", () => {
  it("names what it shows in a heading", () => {
    render(pane({ heading: "Harvard" }));
    expect(screen.getByRole("heading", { name: "Harvard" })).toBeInTheDocument();
  });

  it("after a failed drawing, Try again shows the preview on its way, not the failure", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(pane({ onRetry }));
    const retry = await screen.findByRole("button", { name: /try again/i });
    expect(getDocumentProxy).toHaveBeenCalled();
    expect(screen.getAllByText(/preview unavailable/i).length).toBeGreaterThan(0);

    await userEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    // The parent is now generating a new PDF; the old blob is still in hand.
    rerender(pane({ onRetry, isGenerating: true }));
    expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
    expect(screen.queryByText(/unavailable/i)).toBeNull();
    expect(screen.getByText(/generating preview/i)).toBeInTheDocument();

    // The new PDF fails to draw too: the failure and the button come back.
    rerender(pane({ onRetry, blob: pdfBlob("%PDF-1.7 again") }));
    expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
  });
});
