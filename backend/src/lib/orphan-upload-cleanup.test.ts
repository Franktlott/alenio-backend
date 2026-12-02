import { beforeAll, describe, expect, test } from "bun:test";
import {
  ORPHAN_PROTECTED_ACTIVITY_TYPES,
  collectUploadObjectPathsFromValue,
} from "./orphan-upload-cleanup";

const BUCKET = "alenio-test.appspot.com";

beforeAll(() => {
  process.env.FIREBASE_STORAGE_BUCKET = BUCKET;
});

describe("orphan upload activity media protection", () => {
  test("protects workspace and Alenio posts, not only network posts", () => {
    expect(ORPHAN_PROTECTED_ACTIVITY_TYPES).toContain("network_post");
    expect(ORPHAN_PROTECTED_ACTIVITY_TYPES).toContain("post");
    expect(ORPHAN_PROTECTED_ACTIVITY_TYPES).toContain("alenio_post");
  });

  test("collects imageUrl paths from post metadata", () => {
    const objectPath =
      "users/user-1/uploads/123-IMG_0284.jpg";
    const url = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(
      objectPath,
    )}?alt=media&token=test-token`;

    const paths = collectUploadObjectPathsFromValue({
      body: "How cute",
      imageUrl: url,
      mediaType: "image",
      imageWidth: 960,
      imageHeight: 960,
    });

    expect(paths.has(objectPath)).toBe(true);
  });

  test("durable user media paths are outside the uploads orphan prefix", () => {
    const durable = [
      "users/user-1/posts/123-clip.mp4",
      "users/user-1/profile/header-123-cover.jpg",
      "users/user-1/profile-photos/123-gallery.jpg",
      "users/user-1/seneca-images/123-note.pdf",
      "users/user-1/group-photos/123-group.jpg",
      "teams/team-1/space-photos/123-space.jpg",
      "teams/team-1/photo-123",
      "users/user-1/chat-media/123-clip.mp4",
      "users/user-1/task-attachments/123-doc.pdf",
    ];
    for (const path of durable) {
      expect(/\/uploads\//.test(path)).toBe(false);
    }
    expect(/\/uploads\//.test("users/user-1/uploads/123-clip.mp4")).toBe(true);
  });
});
