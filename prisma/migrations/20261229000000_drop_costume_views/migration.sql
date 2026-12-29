-- Drops the views under the old names that the rename left for the release
-- before it (docs/DECISIONS.md, 083). No release still serving names them.
-- Only the views go: the tables, their rows, the legacy category column, its
-- trigger and its enum type stay.

-- DropView
DROP VIEW "CostumeModel";
DROP VIEW "CostumeCategory";
DROP VIEW "CostumeModelColour";
DROP VIEW "Variant";
