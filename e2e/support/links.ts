// A link opens an account, even in a throwaway database, and failure messages
// end up in public CI logs. Playwright quotes the values and the elements an
// assertion looked at, so nothing here hands it the link: tests compare true,
// false and numbers, and never point a locator or page.goto() at one.
import { expect, type Page } from "@playwright/test";
import { appUrl } from "./test.ts";

const linkSelector = '[data-testid="new-link"]';

const tokenOf = (url: string) => new URL(url).hash.slice(1);

// A link to the activation page of the app under test, with its token after "#"
// and no query. Checked as true or false, which prints nothing of the link.
function expectActivationLink(url: string, appUrl: string, message: string) {
  const wellFormed =
    url.startsWith(`${appUrl}/activate#`) && /#[A-Za-z0-9_-]{43}$/.test(url);
  expect(wellFormed, message).toBe(true);
}

// The link shown after it is created. Only for the app under test.
export async function readNewLink(page: Page, appUrl: string) {
  await expect.poll(() => linksShown(page)).toBe(1);
  const url = await page.evaluate(
    (selector) => document.querySelector(selector)?.textContent ?? "",
    linkSelector,
  );
  expectActivationLink(url, appUrl, "a well-formed activation link is shown");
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

// Next.js runs the clean-up of the screen it left just after it shows the next
// one, so read the document again until the link is gone: an immediate read can
// land between the two.
export async function expectBrowserForgets(page: Page, url: string) {
  await expect.poll(() => browserHolds(page, url)).toBe(false);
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

// A page keeps the token in its address after opening a link, and toHaveURL()
// prints the address it finds. Use this on such a page: it checks the whole
// address, and shows nothing of what follows "?" or "#".
export function expectAddress(page: Page, path: string) {
  return expect
    .poll(() => page.url().replace(/([?#]).+/, "$1…"))
    .toBe(`${appUrl}${path}`);
}

// Changes what is after "#" from inside the page, which is not loaded again: as
// when another link is opened in the same tab.
export async function switchLink(page: Page, url: string) {
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, new URL(url).hash);
}

// Opens a link as tapping it does, with a page that loads with the token already
// in its address, but without page.goto(), which would quote it if it failed or
// timed out.
export async function openLink(page: Page, url: string) {
  // Only what is after "#" is used below, so the rest is checked first.
  expectActivationLink(url, appUrl, "the link to open is well-formed");
  const ready = () =>
    expect(
      page.getByRole("button", { name: "Enregistrer le mot de passe" }),
    ).toBeEnabled();
  await page.goto("/activate");
  await ready();
  await switchLink(page, url);
  // Loaded again, so that the page's scripts start with the token: a page that
  // used a link up just by loading would be caught. A reload that stalls quotes
  // the address too, so its error is replaced: only its kind is kept, never its
  // message or cause.
  await page.reload().catch((error: unknown) => {
    const kind = error instanceof Error ? error.name : "unknown error";
    throw new Error(`the page with the link did not load (${kind})`);
  });
  await ready();
}
