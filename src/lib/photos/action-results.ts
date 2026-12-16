// The results of the photo Server Actions, shared with their message map.

export type PhotoRefusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type PhotoErrors = { photo?: string };

export type UploadPhotoResult =
  | PhotoRefusal
  | { status: "invalid-fields"; errors: PhotoErrors }
  | { status: "updated"; photoKey: string }
  | { status: "not-found" };

export type RemovePhotoResult =
  | PhotoRefusal
  | { status: "removed" | "not-found" | "no-photo" };
