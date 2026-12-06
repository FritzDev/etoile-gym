// The only code that talks to object storage. It uploads, reads and deletes,
// nothing else (docs/DECISIONS.md, 032). The same S3 API serves Neon Object
// Storage in production and the local server in development and tests.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { parseStorageEnv } from "@/lib/core/env";

export type StorageConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export type StoredObject = {
  body: Uint8Array;
  contentType: string;
};

export type PhotoStorage = {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
};

function statusOf(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "$metadata" in error &&
    typeof error.$metadata === "object" &&
    error.$metadata !== null &&
    "httpStatusCode" in error.$metadata
  ) {
    return error.$metadata.httpStatusCode;
  }
  return undefined;
}

export function createPhotoStorage(config: StorageConfig): PhotoStorage {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    // Neon Object Storage, and the local server, use path-style addressing.
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },

    async get(key) {
      try {
        const object = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: key }),
        );
        if (!object.Body) {
          return null;
        }
        return {
          body: await object.Body.transformToByteArray(),
          contentType: object.ContentType ?? "application/octet-stream",
        };
      } catch (error) {
        // A missing object is an answer, not a failure: its route replies 404.
        const status = statusOf(error);
        if (
          status === 404 ||
          (error instanceof Error && error.name === "NoSuchKey")
        ) {
          return null;
        }
        throw error;
      }
    },

    async delete(key) {
      // S3 deletes an absent key without an error, which is what a repeated
      // removal needs.
      await client.send(
        new DeleteObjectCommand({ Bucket: config.bucket, Key: key }),
      );
    },
  };
}

let shared: PhotoStorage | undefined;

// One client per process. Settings are required: without them, no photo can be
// stored, and the app must fail rather than fall back to local files.
export function getPhotoStorage(): PhotoStorage {
  if (!shared) {
    const env = parseStorageEnv(process.env);
    shared = createPhotoStorage({
      endpoint: env.STORAGE_ENDPOINT,
      region: env.STORAGE_REGION,
      bucket: env.STORAGE_BUCKET,
      accessKeyId: env.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    });
  }
  return shared;
}
