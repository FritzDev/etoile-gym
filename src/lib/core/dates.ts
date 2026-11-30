// Dates are stored in UTC, and shown in the club's time zone on every device
// (docs/DECISIONS.md, 011). The one place that formats them.
const TIME_ZONE = "Europe/Paris";

const dateAndTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  dateStyle: "long",
  timeStyle: "short",
});

export function formatDateTime(date: Date) {
  return dateAndTime.format(date);
}
