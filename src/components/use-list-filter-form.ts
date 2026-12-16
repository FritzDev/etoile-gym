"use client";

import type { FormEvent } from "react";
import { useListNavigation } from "@/components/use-list-navigation";

// A list's filters live in the address, so a reader can keep or share a
// selection (docs/DECISIONS.md, 044 and 048): a form submits the fields it
// holds, dropping the empty ones and the page cursor. `useListNavigation`
// applies the address the one way every list does (docs/lessons-learned.md,
// L36). One copy of the form rule, so the next fix reaches every list.
export function useListFilterForm(
  base: string,
  keep: Record<string, string | undefined> = {},
) {
  // A slow navigation keeps the previous screen mounted: `isPending` lets the
  // form dim and refuse input meanwhile.
  const { isPending, navigate } = useListNavigation();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    // The screen's own parameters, such as the `from` of a detail page: a
    // filter change never loses the list it came from.
    for (const [name, value] of Object.entries(keep)) {
      if (value) {
        params.set(name, value);
      }
    }
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value !== "string") {
        continue;
      }
      const trimmed = value.trim();
      if (trimmed !== "") {
        params.set(name, trimmed);
      }
    }
    const search = params.toString();
    navigate(search === "" ? base : `${base}?${search}`);
  }

  return { apply, isPending };
}

// A select sends its form as soon as it changes: one tap, not two.
export function submitOnChange(event: { currentTarget: HTMLSelectElement }) {
  event.currentTarget.form?.requestSubmit();
}
