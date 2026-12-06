// The photo actions, called directly as anyone on the internet could. Sessions
// and cookies are real; only the request headers are faked.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/catalogue/photo.actions";
import { db } from "@/lib/core/db";
import { parseStorageEnv } from "@/lib/core/env";
import { maxUploadBytes } from "@/lib/photos/images";
import {
  photoInvalidMessage,
  photoTooLargeMessage,
  photoUnsupportedMessage,
} from "@/lib/photos/messages";
import { storageKey } from "@/lib/photos/photo-url";
import { createPhotoStorage, type StorageConfig } from "@/lib/photos/storage";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../../tests/support/auth-requests";
import { createCostumeModel } from "../../../../../tests/support/costume-records";
import { emptyDatabase } from "../../../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

function config(): StorageConfig {
  const env = parseStorageEnv(process.env);
  return {
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    bucket: env.STORAGE_BUCKET,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
  };
}

const storage = createPhotoStorage(config());

async function jpeg() {
  return sharp({
    create: {
      width: 600,
      height: 400,
      channels: 3,
      background: { r: 20, g: 120, b: 200 },
    },
  })
    .jpeg()
    .toBuffer();
}

async function form(photo: Blob | null = null) {
  const body = new FormData();
  body.set("costumeModelId", (await model()).id);
  if (photo) {
    body.set("photo", photo, "photo.jpg");
  }
  return body;
}

let currentModel: Awaited<ReturnType<typeof createCostumeModel>> | undefined;
async function model() {
  currentModel ??= await createCostumeModel(db);
  return currentModel;
}

beforeEach(async () => {
  incoming.cookie = "";
  currentModel = undefined;
  vi.mocked(refresh).mockClear();
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.21.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const response = await sendSignIn(user.email, user.password, {
    ip: nextAddress(),
  });
  incoming.cookie = cookieOf(response);
  return user;
}

describe("who may change a photo", () => {
  test.each(["signed-out", "forbidden"])(
    "refuses a %s caller and stores nothing",
    async (refusal) => {
      const target = await model();
      if (refusal === "forbidden") {
        await signedIn("COACH");
      }
      const body = new FormData();
      body.set("costumeModelId", target.id);
      body.set("photo", new File([await jpeg()], "photo.jpg"), "photo.jpg");

      expect(await actions.uploadModelPhoto(body)).toEqual({
        status: refusal,
      });
      expect(
        await actions.deleteModelPhoto({ costumeModelId: target.id }),
      ).toEqual({ status: refusal });
      expect(
        await db.costumeModel.findUniqueOrThrow({ where: { id: target.id } }),
      ).toMatchObject({ photoKey: null });
    },
  );
});

describe("uploading a photo", () => {
  test("adds both sizes, then a replacement removes the first ones", async () => {
    await signedIn("ADMIN");

    const first = await actions.uploadModelPhoto(
      await form(new File([await jpeg()], "photo.jpg")),
    );
    expect(first.status).toBe("updated");
    if (first.status !== "updated") {
      return;
    }
    expect(refresh).toHaveBeenCalledOnce();
    expect(
      await storage.get(storageKey(first.photoKey, "thumb")),
    ).not.toBeNull();
    expect(
      await storage.get(storageKey(first.photoKey, "full")),
    ).not.toBeNull();

    vi.mocked(refresh).mockClear();
    const second = await actions.uploadModelPhoto(
      await form(new File([await jpeg()], "photo.jpg")),
    );
    expect(second.status).toBe("updated");
    if (second.status !== "updated") {
      return;
    }
    expect(refresh).toHaveBeenCalledOnce();
    expect(second.photoKey).not.toBe(first.photoKey);
    expect(await storage.get(storageKey(first.photoKey, "thumb"))).toBeNull();
    expect(await storage.get(storageKey(first.photoKey, "full"))).toBeNull();
    expect(
      await storage.get(storageKey(second.photoKey, "full")),
    ).not.toBeNull();
  });

  test("removes both sizes and the row's key", async () => {
    await signedIn("ADMIN");
    const uploaded = await actions.uploadModelPhoto(
      await form(new File([await jpeg()], "photo.jpg")),
    );
    if (uploaded.status !== "updated") {
      throw new Error(uploaded.status);
    }
    vi.mocked(refresh).mockClear();

    expect(
      await actions.deleteModelPhoto({ costumeModelId: (await model()).id }),
    ).toEqual({ status: "removed" });
    expect(refresh).toHaveBeenCalledOnce();
    expect(
      await storage.get(storageKey(uploaded.photoKey, "thumb")),
    ).toBeNull();
    expect(await storage.get(storageKey(uploaded.photoKey, "full"))).toBeNull();
    expect(
      await actions.deleteModelPhoto({ costumeModelId: (await model()).id }),
    ).toEqual({ status: "no-photo" });
  });

  test.each([
    ["no input", undefined, "invalid"],
    ["another kind of input", { costumeModelId: randomUUID() }, "invalid"],
  ])("refuses %s", async (_case, input, status) => {
    await signedIn("ADMIN");

    expect(await actions.uploadModelPhoto(input)).toEqual({ status });
  });

  test("refuses a form without a photo", async () => {
    await signedIn("ADMIN");

    expect(await actions.uploadModelPhoto(await form())).toEqual({
      status: "invalid-fields",
      errors: { photo: photoInvalidMessage },
    });
  });

  test("refuses an empty file", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.uploadModelPhoto(await form(new File([], "empty.jpg"))),
    ).toEqual({
      status: "invalid-fields",
      errors: { photo: photoInvalidMessage },
    });
  });

  test("refuses a file above the stated size", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.uploadModelPhoto(
        await form(new File([new Uint8Array(maxUploadBytes + 1)], "big.jpg")),
      ),
    ).toEqual({
      status: "invalid-fields",
      errors: { photo: photoTooLargeMessage },
    });
  });

  test("refuses content that is not an image", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.uploadModelPhoto(
        await form(new File(["not an image"], "fake.jpg")),
      ),
    ).toEqual({
      status: "invalid-fields",
      errors: { photo: photoInvalidMessage },
    });
  });

  test("refuses an image format the app does not serve", async () => {
    await signedIn("ADMIN");
    const gif = await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .gif()
      .toBuffer();

    expect(
      await actions.uploadModelPhoto(await form(new File([gif], "photo.gif"))),
    ).toEqual({
      status: "invalid-fields",
      errors: { photo: photoUnsupportedMessage },
    });
  });

  test("reports an unknown costume", async () => {
    await signedIn("ADMIN");
    const body = new FormData();
    body.set("costumeModelId", randomUUID());
    body.set("photo", new File([await jpeg()], "photo.jpg"), "photo.jpg");

    expect(await actions.uploadModelPhoto(body)).toEqual({
      status: "not-found",
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("removing a photo", () => {
  test.each([undefined, null, "text", {}, { costumeModelId: "not-a-uuid" }])(
    "refuses an invalid request: %j",
    async (input) => {
      await signedIn("ADMIN");

      expect(await actions.deleteModelPhoto(input)).toEqual({
        status: "invalid",
      });
    },
  );

  test("reports an unknown costume", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.deleteModelPhoto({ costumeModelId: randomUUID() }),
    ).toEqual({ status: "not-found" });
    expect(refresh).not.toHaveBeenCalled();
  });
});
