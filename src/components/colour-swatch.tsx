import { cn } from "cn";

// A colour's swatch. It never stands alone: the colour's name is written next
// to it (docs/DECISIONS.md, 022). The background is data, not a theme colour.
export function ColourSwatch({
  hex,
  className,
}: {
  hex: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-swatch={hex}
      className={cn(
        "size-4 shrink-0 rounded-full border border-input",
        className,
      )}
      style={{ backgroundColor: hex }}
    />
  );
}
