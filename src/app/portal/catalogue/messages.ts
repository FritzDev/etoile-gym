// The words of the coaches' catalogue. Terms follow docs/GLOSSARY.md.
export function availableCountLabel(quantity: number, size: string | null) {
  const count = `${quantity} disponible${quantity > 1 ? "s" : ""}`;
  return size === null ? count : `${count} en ${size}`;
}

// The detail of one size: what can be booked, of what the club owns.
export function variantQuantityLabel(available: number, total: number) {
  return `${available} disponible${available > 1 ? "s" : ""} sur ${total}`;
}
