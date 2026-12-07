import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { PageSkeleton } from "./page-skeleton";

describe("PageSkeleton", () => {
  test("is announced as a busy page and never blank", () => {
    const markup = renderToStaticMarkup(<PageSkeleton />);

    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("Chargement…");
  });

  test("keeps the shapes of the page it stands in for", () => {
    const markup = renderToStaticMarkup(<PageSkeleton />);

    // A title, a search field and filter chips, then the cards of a list.
    expect(markup).toContain("h-8");
    expect(markup).toContain("h-12");
    expect(markup).toContain("rounded-full");
    expect(markup).toContain("sm:grid-cols-2");
    expect(markup.match(/data-slot="skeleton"/g)?.length ?? 0).toBeGreaterThan(
      10,
    );
  });
});
