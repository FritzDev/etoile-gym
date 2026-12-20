// The results the catalogue Server Actions answer with. They live in src/lib,
// not in the actions module, so the message map can read them without src/lib
// importing from src/app (CLAUDE.md, "Layout").

import type { CatalogueErrors } from "@/lib/catalogue/catalogue-schemas";
import type { VariantColourProblem } from "@/lib/catalogue/variant-colour";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type CreateModelResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "created"; articleModelId: string }
  | { status: "category-unavailable" };

export type UpdateModelResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "updated" | "not-found" }
  | { status: "category-unavailable" }
  // A variant counts stock in a colour the form removed.
  | { status: "colour-in-use" };

export type ModelArchiveResult =
  | Refusal
  | { status: "not-found" }
  | { status: "archived" | "restored" | "already-archived" | "already-active" };

export type CreateVariantResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | {
      status: "created";
      variantId: string;
    }
  | {
      status: "size-taken";
      archived: boolean;
      variantId: string | null;
      label: string;
    }
  | { status: "model-not-found" }
  | { status: "model-archived" }
  // The colour was deactivated since the form was loaded.
  | { status: "color-unavailable" }
  | { status: VariantColourProblem };

export type UpdateVariantResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "updated" | "not-found" }
  | { status: "not-enough-available"; outQty: number }
  | {
      status: "size-taken";
      archived: boolean;
      variantId: string | null;
      label: string;
    };

export type VariantArchiveResult =
  | Refusal
  | { status: "not-found" }
  | { status: "archived" | "restored" | "already-archived" | "already-active" }
  // Restoring a variant the article's colour setting no longer allows.
  | { status: VariantColourProblem };

// What counting an article's stock by colour, or no longer, answers with
// (docs/DECISIONS.md, 080).
export type StockByColourResult =
  | Refusal
  | { status: "converted"; stockByColour: boolean }
  | { status: "not-found" | "model-archived" }
  // The article is already in the state the form asked for: it was changed
  // since the screen was loaded.
  | { status: "already-set" }
  // Something is reserved or checked out: nothing is converted.
  | { status: "stock-out"; outQty: number }
  // The article has no colour to count in.
  | { status: "no-colour" }
  // The article's sizes changed since the form was loaded.
  | { status: "sizes-changed" }
  | { status: "color-unavailable" }
  | { status: "colour-not-of-article" }
  // An archived variant of the same size and colour has more pieces out than
  // the quantity asked for.
  | { status: "not-enough-available"; outQty: number };
