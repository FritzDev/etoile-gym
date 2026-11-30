// The one spelling of a costume name or a variant label (docs/DECISIONS.md,
// 028). Invisible formatting characters are dropped, every kind of space
// becomes a single space, the ends are trimmed, and the text is composed.
// The database enforces the same spelling, so both sides of a write must agree.
export function normalizeCostumeText(value: string) {
  return (
    value
      // Zero-width spaces, joiners, soft hyphens, the byte-order mark and the
      // other format characters render as nothing and could make two labels look
      // the same.
      .replace(/\p{Cf}/gu, "")
      // Tabs, line breaks, no-break spaces, figure spaces and the other Unicode
      // spaces all count as a space.
      .replace(/\s+/gu, " ")
      .trim()
      // A decomposed accent must become the composed one the database expects.
      .normalize("NFC")
  );
}
