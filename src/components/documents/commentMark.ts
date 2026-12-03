import { Mark, mergeAttributes } from "@tiptap/react";

// Shared documents, comments (D134): the fragment a thread is about, marked in
// the text with the thread's id. The mark lives in the Y.Doc, so it travels
// and moves with the text for everyone; whether it shows (an open thread) is
// decided by the comments panel, not by the mark. Several threads may cover
// the same words (`excludes: ""`), and typing at a fragment's edge does not
// stretch it (`inclusive: false`).
export const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "",

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-comment-id"),
        renderHTML: (attributes: { id?: string | null }) => (attributes.id ? { "data-comment-id": attributes.id } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-comment-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});
