// The tone of a stock label (docs/DECISIONS.md, 041). The label always names
// the quantity or « Épuisé », so the pastel tone only helps a coach spot it.
// Sold out is danger; one left warns; the rest is settled.
import type { StatusTone } from "@/lib/core/status-tones";

export function stockTone(availableQty: number, soldOut = false): StatusTone {
  if (soldOut || availableQty === 0) {
    return "danger";
  }
  return availableQty === 1 ? "warning" : "success";
}
