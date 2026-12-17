import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AUTHOR_URL, PortalFooterLine } from "./portal-footer";

afterEach(() => {
  vi.useRealTimers();
});

describe("PortalFooterLine", () => {
  test("shows the club's Paris year and a link to Fritz's profile in a new tab", () => {
    vi.useFakeTimers();
    // Midnight in Paris is 23:00 UTC in winter: this instant is 1 January 2027.
    vi.setSystemTime(new Date("2026-12-31T23:30:00.000Z"));

    const markup = renderToStaticMarkup(<PortalFooterLine />).replace(
      /<!-- -->/g,
      "",
    );

    expect(markup).toContain("© 2027 Etoile Gym · Fait avec");
    expect(markup).toContain("par");
    expect(markup).toContain("Fritz");
    expect(markup).toContain("Copyright 2027 Etoile Gym. Fait avec amour par");
    expect(markup).not.toContain("❤");

    const anchor = markup.match(/<a\b[^>]*>/)?.[0] ?? "";
    expect(AUTHOR_URL).toBe("https://github.com/FritzDev/");
    expect(anchor).toContain(`href="${AUTHOR_URL}"`);
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener noreferrer"');
    expect(anchor).toContain("min-h-11");
    expect(anchor).toContain("focus-visible:ring-3");

    const heart = markup.match(/<svg\b[^>]*>/)?.[0] ?? "";
    expect(heart).toContain('aria-hidden="true"');
    expect(heart).toContain("fill-destructive");
    expect(heart).toContain("text-destructive");
    expect(markup).not.toMatch(/\bbrand\b/);
    expect(markup).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
