import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ModelPhoto } from "./model-photo";

describe("ModelPhoto", () => {
  test("renders a photo whole inside its box, on the secondary surface", () => {
    const markup = renderToStaticMarkup(
      <ModelPhoto photoKey="00000000-0000-4000-8000-000000000000" />,
    );

    expect(markup).toContain("object-contain");
    expect(markup).not.toContain("object-cover");
    expect(markup).toContain("bg-secondary");
    expect(markup).toContain('data-photo="thumb"');
    expect(markup).toContain(
      'src="/api/photos/00000000-0000-4000-8000-000000000000/thumb"',
    );
  });

  test("uses the full photo size when asked", () => {
    const markup = renderToStaticMarkup(
      <ModelPhoto
        photoKey="00000000-0000-4000-8000-000000000000"
        size="full"
        alt="Photo du costume"
      />,
    );

    expect(markup).toContain('data-photo="full"');
    expect(markup).toContain(
      'src="/api/photos/00000000-0000-4000-8000-000000000000/full"',
    );
    expect(markup).toContain('alt="Photo du costume"');
    expect(markup).toContain("object-contain");
  });

  test("keeps the placeholder when there is no photo", () => {
    const markup = renderToStaticMarkup(
      <ModelPhoto photoKey={null} className="h-40 w-full" />,
    );

    expect(markup).toContain('data-photo="placeholder"');
    expect(markup).toContain("bg-secondary");
    expect(markup).toContain("h-40 w-full");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("object-contain");
  });
});
