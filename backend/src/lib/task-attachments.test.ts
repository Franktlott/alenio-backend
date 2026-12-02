import { describe, expect, test } from "bun:test";
import {
  resolveTaskAttachments,
  taskAttachmentUrlsFromRow,
  taskAttachmentsFromRow,
} from "./task-attachments";

describe("resolveTaskAttachments", () => {
  test("accepts up to three images", () => {
    const result = resolveTaskAttachments({
      attachments: [
        { url: "https://cdn.example/a.jpg", type: "image" },
        { url: "https://cdn.example/b.jpg", type: "image" },
        { url: "https://cdn.example/c.jpg", type: "image" },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attachments).toHaveLength(3);
    expect(result.attachmentUrl).toBe("https://cdn.example/a.jpg");
  });

  test("rejects more than three images or mixed media", () => {
    expect(
      resolveTaskAttachments({
        attachments: [
          { url: "https://cdn.example/a.jpg", type: "image" },
          { url: "https://cdn.example/b.jpg", type: "image" },
          { url: "https://cdn.example/c.jpg", type: "image" },
          { url: "https://cdn.example/d.jpg", type: "image" },
        ],
      }).ok,
    ).toBe(false);
    expect(
      resolveTaskAttachments({
        attachments: [
          { url: "https://cdn.example/a.jpg", type: "image" },
          { url: "https://cdn.example/doc.pdf", type: "pdf" },
        ],
      }).ok,
    ).toBe(false);
  });

  test("accepts a single PDF and legacy attachmentUrl", () => {
    const pdf = resolveTaskAttachments({
      attachments: [
        {
          url: "https://cdn.example/doc.pdf",
          type: "pdf",
          name: "Plan.pdf",
          mimeType: "application/pdf",
        },
      ],
    });
    expect(pdf).toEqual({
      ok: true,
      attachments: [
        {
          url: "https://cdn.example/doc.pdf",
          type: "pdf",
          name: "Plan.pdf",
          mimeType: "application/pdf",
        },
      ],
      attachmentUrl: "https://cdn.example/doc.pdf",
    });

    expect(
      resolveTaskAttachments({
        attachmentUrl: "https://cdn.example/legacy.jpg",
      }),
    ).toEqual({
      ok: true,
      attachments: [{ url: "https://cdn.example/legacy.jpg", type: "image" }],
      attachmentUrl: "https://cdn.example/legacy.jpg",
    });
  });
});

describe("taskAttachmentsFromRow", () => {
  test("falls back to attachmentUrl when JSON is empty", () => {
    expect(
      taskAttachmentsFromRow({
        attachments: null,
        attachmentUrl: "https://cdn.example/legacy.jpg",
      }),
    ).toEqual([{ url: "https://cdn.example/legacy.jpg", type: "image" }]);
  });

  test("collects unique storage urls for delete cascades", () => {
    expect(
      taskAttachmentUrlsFromRow({
        attachments: [
          { url: "https://cdn.example/a.jpg", type: "image" },
          { url: "https://cdn.example/b.jpg", type: "image" },
        ],
        attachmentUrl: "https://cdn.example/a.jpg",
      }),
    ).toEqual([
      "https://cdn.example/a.jpg",
      "https://cdn.example/b.jpg",
    ]);
  });
});
