// A colour's swatch. It never stands alone: the colour's name is written next
// to it (docs/DECISIONS.md, 022). The background is data, not a theme colour.
export function ColourSwatch({
  hex,
  className = "size-4",
}: {
  hex: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-swatch={hex}
      className={`${className} shrink-0 rounded-full border border-input`}
      style={{ backgroundColor: hex }}
    />
  );
}
