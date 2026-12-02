// The one spelling of a costume name (docs/DECISIONS.md, 028). A variant's size
// is a fixed value, so no label is normalized any more (decision 035).
// Invisible formatting characters are dropped, every kind of space becomes a
// single space, the ends are trimmed, and the text is composed. The database
// enforces the same spelling, so both sides of a write must agree.
export function normalizeCostumeText(value: string) {
  return (
    value
      // Zero-width spaces, joiners, soft hyphens, the byte-order mark and the
      // other format characters render as nothing and could make two names look
      // the same.
      .replace(/\p{Cf}/gu, "")
      // Tabs, line breaks, no-break spaces, figure spaces and the other Unicode
      // spaces all count as a space. U+0085 (next line) is a control character
      // that PostgreSQL may treat as a space, so it counts as one too.
      .replace(/[\s\u0085]+/gu, " ")
      // What is left of the control characters (NUL among them) cannot be
      // stored in a PostgreSQL text column, and the database check refuses it.
      // Removing one between two spaces would leave two spaces, so fold the
      // spaces once more afterwards.
      .replace(/\p{Cc}/gu, "")
      .replace(/\s+/gu, " ")
      .trim()
      // A decomposed accent must become the composed one the database expects.
      .normalize("NFC")
  );
}
