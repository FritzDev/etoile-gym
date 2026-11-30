import { cn } from "cn";
import { ImageIcon } from "lucide-react";

// Photos arrive with T007. Until then, and for a model without a photo, the
// card keeps the same shape so the list does not jump once photos exist.
export function ModelPhoto({ className }: { className?: string }) {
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
