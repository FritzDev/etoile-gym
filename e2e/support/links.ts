// A link opens an account, even in a throwaway database, and failure messages
// end up in public CI logs. Playwright quotes the values and the elements an
// assertion looked at, so nothing here hands it the link: tests compare true,
// false and numbers, and never point a locator or page.goto() at one.
import { expect, type Page } from "@playwright/test";

const linkSelector = '[data-testid="new-link"]';

const tokenOf = (url: string) => new URL(url).hash.slice(1);

// The link shown after it is created. Only for the app under test.
export async function readNewLink(page: Page, appUrl: string) {
  await expect.poll(() => linksShown(page)).toBe(1);
  const url = await page.evaluate(
    (selector) => document.querySelector(selector)?.textContent ?? "",
    linkSelector,
  );
  const wellFormed =
    url.startsWith(`${appUrl}/activate#`) && /#[A-Za-z0-9_-]{43}$/.test(url);
  expect(wellFormed, "a well-formed activation link is shown").toBe(true);
  return url;
}

// How many links are in the page, hidden pages included.
export function linksShown(page: Page) {
  return page.evaluate(
    (selector) => document.querySelectorAll(selector).length,
    linkSelector,
  );
}

// Whether the token is left anywhere the next person could find it: the page,
// including pages Next.js keeps hidden, its form fields, the address, the
// history entry, and the browser's storage and cookies.
export function browserHolds(page: Page, url: string) {
  return page.evaluate((token) => {
    const places = [
      document.documentElement.outerHTML,
      ...Array.from(document.querySelectorAll("input, textarea"), (field) =>
        String((field as HTMLInputElement).value),
      ),
      location.href,
      JSON.stringify(history.state),
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      document.cookie,
    ];
    return places.some((place) => place.includes(token));
  }, tokenOf(url));
}

// Records whether any address sent to the server carries the token. Call the
// returned function to ask.
export function watchRequests(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    sent.push(request.url(), request.headers().referer ?? "");
  });
  return (url: string) => sent.some((value) => value.includes(tokenOf(url)));
}

// Opens a link without page.goto(), which would quote it if it failed or timed
// out. What is after "#" is set from inside the page.
export async function openLink(page: Page, url: string) {
  await page.goto("/activate");
  await expect(
    page.getByRole("button", { name: "Enregistrer le mot de passe" }),
  ).toBeEnabled();
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, new URL(url).hash);
}
