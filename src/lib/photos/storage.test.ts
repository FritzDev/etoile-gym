import { describe, expect, test, vi } from "vitest";
import { createPhotoStorage, type StorageConfig } from "@/lib/photos/storage";

const send = vi.hoisted(() => vi.fn());
vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class {
    send = send;
  },
  PutObjectCommand: class {
    constructor(readonly input: unknown) {}
  },
  GetObjectCommand: class {
    constructor(readonly input: unknown) {}
  },
  DeleteObjectCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

const config: StorageConfig = {
  endpoint: "http://127.0.0.1:8333",
  region: "us-east-1",
  bucket: "test-bucket",
  accessKeyId: "access",
  secretAccessKey: "secret",
};

const storage = createPhotoStorage(config);

function noSuchKey() {
  const error = new Error("NoSuchKey");
  error.name = "NoSuchKey";
  return error;
}

describe("photo storage answers", () => {
  test("reads an object with its content type", async () => {
    send.mockResolvedValueOnce({
      Body: { transformToByteArray: async () => new Uint8Array([1, 2]) },
      ContentType: "image/webp",
    });

    expect(await storage.get("key")).toEqual({
      body: new Uint8Array([1, 2]),
      contentType: "image/webp",
    });
  });

  test("falls back to a generic content type", async () => {
    send.mockResolvedValueOnce({
      Body: { transformToByteArray: async () => new Uint8Array() },
    });

    expect(await storage.get("key")).toMatchObject({
      contentType: "application/octet-stream",
    });
  });

  test("answers null when the answer holds no body", async () => {
    send.mockResolvedValueOnce({});

    expect(await storage.get("key")).toBeNull();
  });

  test.each([
    ["a 404 answer", { $metadata: { httpStatusCode: 404 } }],
    ["a NoSuchKey error", noSuchKey()],
  ])("answers null for %s", async (_case, error) => {
    send.mockRejectedValueOnce(error);

    expect(await storage.get("missing")).toBeNull();
  });

  test("lets any other error through", async () => {
    send.mockRejectedValueOnce(new Error("connection refused"));
    await expect(storage.get("key")).rejects.toThrow("connection refused");

    // An error that carries no status is not a missing object either.
    send.mockRejectedValueOnce({ kind: "unknown" });
    await expect(storage.get("key")).rejects.toEqual({ kind: "unknown" });
  });

  test("uploads and deletes through the same client", async () => {
    send.mockResolvedValue({});

    await storage.put("key", new Uint8Array([1]), "image/webp");
    await storage.delete("key");

    expect(send).toHaveBeenCalledTimes(2);
  });
});
