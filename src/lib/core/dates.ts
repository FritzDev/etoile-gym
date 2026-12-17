// Dates are stored in UTC, and shown and typed in the club's time zone on
// every device (docs/DECISIONS.md, 011). The one place that converts them.
const TIME_ZONE = "Europe/Paris";

const dateAndTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  dateStyle: "long",
  timeStyle: "short",
});

export function formatDateTime(date: Date) {
  return dateAndTime.format(date);
}

const dateOnly = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  dateStyle: "long",
});

// A day without its time, for a short label such as a chip.
export function formatDate(date: Date) {
  return dateOnly.format(date);
}

// The parts of a Date as a clock and a calendar in Paris. Hour 0 is "00", never
// "24", so a datetime-local field can show them.
const parisParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

type WallClock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

// The calendar year in Paris at that instant, so a yearly notice turns over at
// midnight in the club's time zone, not UTC.
export function currentParisYear(date: Date = new Date()) {
  return parisWallClock(date).year;
}

function parisWallClock(date: Date): WallClock {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const part of parisParts.formatToParts(date)) {
    if (part.type !== "literal") {
      parts[part.type] = part.value;
    }
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

const oneDay = 24 * 60 * 60 * 1000;

// How far Paris is from UTC at that instant, in milliseconds.
function offsetAt(date: Date) {
  const wall = parisWallClock(date);
  return (
    Date.UTC(
      wall.year,
      wall.month - 1,
      wall.day,
      wall.hour,
      wall.minute,
      wall.second,
    ) - date.getTime()
  );
}

function sameWallClock(date: Date, wanted: WallClock) {
  const wall = parisWallClock(date);
  return (
    wall.year === wanted.year &&
    wall.month === wanted.month &&
    wall.day === wanted.day &&
    wall.hour === wanted.hour &&
    wall.minute === wanted.minute &&
    wall.second === wanted.second
  );
}

const localDateTimePattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

// Reads a datetime-local value as Paris time. Returns null for an impossible
// date, and for a time that the March change skips. In October a time exists
// twice: the earlier instant is taken, so the choice is deterministic.
export function parseParisDateTime(value: string): Date | null {
  const match = localDateTimePattern.exec(value);
  if (!match) {
    return null;
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wanted = { year, month, day, hour, minute, second: 0 };
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(asUtc);
  // Date.UTC turns 31 February into March: the parts must stay the same.
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }

  // A change of clock gives two offsets around that day; elsewhere both are
  // the same. Only a candidate that reads back as the typed time is real.
  const offsets = new Set([
    offsetAt(new Date(asUtc - oneDay)),
    offsetAt(new Date(asUtc + oneDay)),
  ]);
  const candidates = [...offsets]
    .map((offset) => asUtc - offset)
    .filter((candidate) => sameWallClock(new Date(candidate), wanted));
  if (candidates.length === 0) {
    return null;
  }
  return new Date(Math.min(...candidates));
}

// The Paris date and time as a datetime-local value, for an admin form.
export function formatParisDateTimeInput(date: Date) {
  const wall = parisWallClock(date);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${wall.year}-${two(wall.month)}-${two(wall.day)}T${two(wall.hour)}:${two(wall.minute)}`;
}

// A datetime-local value read back as the instant it stands for. The value
// carries no offset, and the minute it shows has no seconds, so on its own it
// cannot say which of the two October 02:30 it means. When the field still
// shows what was stored, keep that exact instant: an admin who edits only the
// other field must not move it by an hour, nor lose its seconds.
export function resolveParisDateTimeInput(value: string, stored: Date | null) {
  if (stored !== null && formatParisDateTimeInput(stored) === value) {
    return stored;
  }
  return parseParisDateTime(value);
}
