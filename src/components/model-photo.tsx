import { cn } from "cn";
import { ImageIcon } from "lucide-react";
import { type PhotoSize, photoUrl } from "@/lib/photos/photo-url";

// A model's photo, served by the app's own access-checked route (decision 032).
// Lists show the thumbnail and load it lazily; a model's own screens show the
// full photo. The Next.js image optimizer is not used: it does not forward the
// sign-in cookie. A model without a photo keeps the same shape, so the list
// does not jump once one is added.
export function ModelPhoto({
  photoKey,
  size = "thumb",
  alt = "",
  className,
}: {
  photoKey: string | null;
  size?: PhotoSize;
  alt?: string;
  className?: string;
}) {
  if (!photoKey) {
    return (
      <div
        data-photo="placeholder"
        aria-hidden="true"
        className={cn(
          "flex items-center justify-center rounded-lg bg-secondary text-muted-foreground",
          className,
        )}
      >
        <ImageIcon className="size-8" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        // The box keeps its size and the photo stays whole inside it, centered
        // on the secondary surface. The image is capped at its stored size so
        // a small photo is never enlarged.
        "flex items-center justify-center overflow-hidden rounded-lg bg-secondary",
        size === "thumb" ? "size-20" : "size-40",
        className,
      )}
    >
      {/* biome-ignore lint/performance/noImgElement: the image optimizer drops the session cookie. */}
      <img
        data-photo={size}
        src={photoUrl(photoKey, size)}
        alt={alt}
        loading={size === "thumb" ? "lazy" : "eager"}
        decoding="async"
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
}
