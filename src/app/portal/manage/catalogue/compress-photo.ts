// The browser shrinks a phone photo before it is sent. The host refuses a
// request above about 4.5 MB, and common phone photos are larger, so the
// original is never posted: a 1600 px JPEG is prepared here (decision 032).
export const maxSendBytes = 3.5 * 1024 * 1024;

const longestSide = 1600;
const qualities = [0.85, 0.7, 0.55, 0.4] as const;

function toJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", quality);
  });
}

export type CompressedPhoto =
  | { status: "ok"; file: File }
  | { status: "failed" };

export async function compressPhoto(file: File): Promise<CompressedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { status: "failed" };
  }

  try {
    const scale = Math.min(
      1,
      longestSide / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return { status: "failed" };
    }
    // JPEG has no transparency: a white sheet matches the app's background.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of qualities) {
      const blob = await toJpeg(canvas, quality);
      if (blob && blob.size <= maxSendBytes) {
        return {
          status: "ok",
          file: new File([blob], "photo.jpg", { type: "image/jpeg" }),
        };
      }
    }
    return { status: "failed" };
  } finally {
    bitmap.close();
  }
}
