import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ModelPhoto } from "./model-photo";

function elements(markup: string) {
  return [...markup.matchAll(/<([a-z0-9]+)([^>]*)>/g)].map(
    ([, name, attrs]) => {
      const classMatch = attrs.match(/\bclass="([^"]*)"/);
      return {
        name,
        attrs,
        classes: classMatch ? classMatch[1].split(/\s+/).filter(Boolean) : [],
      };
    },
  );
}

describe("ModelPhoto", () => {
  test("renders a photo whole inside its box, on the secondary surface", () => {
    const markup = renderToStaticMarkup(
      <ModelPhoto
        photoKey="00000000-0000-4000-8000-000000000000"
        className="size-12"
      />,
    );
    const wrapper = elements(markup).find((element) => element.name === "div");
    const image = elements(markup).find((element) => element.name === "img");

    expect(wrapper?.classes).toEqual(
      expect.arrayContaining(["overflow-hidden", "bg-secondary", "size-12"]),
    );
    expect(wrapper?.classes).not.toContain("object-contain");

    expect(image?.attrs).toContain('data-photo="thumb"');
    expect(image?.attrs).toContain(
      'src="/api/photos/00000000-0000-4000-8000-000000000000/thumb"',
    );
    expect(image?.classes).toEqual(
      expect.arrayContaining(["object-contain", "max-h-full", "max-w-full"]),
    );
    expect(image?.classes).not.toContain("size-12");
    expect(image?.classes).not.toContain("object-cover");
  });

  test("uses the full photo size when asked", () => {
    const markup = renderToStaticMarkup(
      <ModelPhoto
        photoKey="00000000-0000-4000-8000-000000000000"
        size="full"
        alt="Photo de l’article"
      />,
    );
    const image = elements(markup).find((element) => element.name === "img");

    expect(image?.attrs).toContain('data-photo="full"');
    expect(image?.attrs).toContain(
      'src="/api/photos/00000000-0000-4000-8000-000000000000/full"',
    );
    expect(image?.attrs).toContain('alt="Photo de l’article"');
    expect(image?.classes).toContain("object-contain");
  });

  test("keeps the placeholder when there is no photo", () => {
    const markup = renderToStaticMarkup(
      <ModelPhoto photoKey={null} className="h-40 w-full" />,
    );
    const placeholder = elements(markup).find(
      (element) => element.name === "div",
    );

    expect(placeholder?.attrs).toContain('data-photo="placeholder"');
    expect(placeholder?.classes).toEqual(
      expect.arrayContaining(["bg-secondary", "h-40", "w-full"]),
    );
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("object-contain");
  });
});
