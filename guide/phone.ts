import { devices } from "@playwright/test";

// The phone of the guide's screenshots: the narrowest screen the end-to-end
// tests support, a little shorter so that a printed page holds four steps,
// drawn at twice its size so the images stay sharp, set to
// French and to Paris time so date fields read as a coach's phone shows them.
export const phone = {
  ...devices["Pixel 7"],
  viewport: { width: 360, height: 640 },
  deviceScaleFactor: 2,
  locale: "fr-FR",
  timezoneId: "Europe/Paris",
};
