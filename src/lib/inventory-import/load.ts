// Loads a validated data file. It only adds: an article that is already there
// keeps everything it has, its sizes and stock above all
// (docs/DECISIONS.md, 071). Also loaded by scripts run with Node.
import type { PrismaClient } from "@/generated/prisma/client";
import { sizeValueLabel, sizeValueRank } from "@/lib/catalogue/sizes";
import { normalizeNameText } from "@/lib/core/name-text";
import {
  sizeFromLabel,
  type ValidData,
} from "@/lib/inventory-import/data-file";
import { preparePhoto } from "@/lib/photos/images";
import { saveModelPhoto } from "@/lib/photos/photos";
import type { PhotoStorage } from "@/lib/photos/storage";

export type LoadOptions = {
  client: PrismaClient;
  storage: PhotoStorage;
  data: ValidData;
  readPhoto: (name: string) => Promise<Uint8Array>;
  // False is the dry run: it reads and reports, and writes nothing.
  apply: boolean;
  print: (line: string) => void;
};

// Names match ignoring case and accents, as the database's unique indexes do.
function fold(name: string) {
  return normalizeNameText(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function byName<T extends { name: string }>(rows: readonly T[]) {
  return new Map(rows.map((row) => [fold(row.name), row]));
}

export async function runLoad({
  client,
  storage,
  data,
  readPhoto,
  apply,
  print,
}: LoadOptions) {
  const models = data.models.filter((model) => model.skip === undefined);
  const categories = byName(await client.articleCategory.findMany());
  const colours = byName(await client.colour.findMany());
  const proposed = byName(data.newColours);

  // Everything that can refuse the load is checked before the first write.
  // A deactivated category or colour is never newly given to an article, as in
  // the app (docs/DECISIONS.md, 036 and 067).
  const known = await client.articleModel.findMany({
    where: { id: { in: models.map(({ id }) => id) } },
    select: {
      id: true,
      photoKey: true,
      archivedAt: true,
      stockByColour: true,
      variants: { select: { sizeValue: true } },
    },
  });
  const existingById = new Map(known.map((row) => [row.id, row]));
  const errors = models
    .filter((model) => !existingById.has(model.id))
    .flatMap((model) => {
      const category = categories.get(fold(model.category));
      return [
        ...(category
          ? category.deactivatedAt
            ? [
                `${model.source}: category « ${model.category} » is deactivated.`,
              ]
            : []
          : [`${model.source}: unknown category « ${model.category} ».`]),
        ...model.colours.flatMap((name) => {
          const colour = colours.get(fold(name));
          if (colour?.deactivatedAt) {
            return [`${model.source}: colour « ${name} » is deactivated.`];
          }
          return colour || proposed.has(fold(name))
            ? []
            : [`${model.source}: unknown colour « ${name} ».`];
        }),
      ];
    });
  const photos = new Map<string, Uint8Array>();
  for (const { photo, source } of models) {
    if (photo !== null) {
      try {
        photos.set(photo, await readPhoto(photo));
      } catch {
        errors.push(`${source}: photo ${photo} cannot be read.`);
      }
    }
  }
  if (errors.length > 0) {
    errors.forEach(print);
    return { status: "refused" as const, errors };
  }

  const counts = { colours: 0, articles: 0, sizes: 0, photos: 0 };
  const failedPhotos: string[] = [];
  let nextSortOrder =
    Math.max(-1, ...[...colours.values()].map((c) => c.sortOrder)) + 1;
  const used = new Set(
    models
      .filter((model) => !existingById.has(model.id))
      .flatMap((model) => model.colours.map(fold)),
  );
  for (const [key, { name, hex }] of proposed) {
    if (colours.has(key) || !used.has(key)) {
      continue;
    }
    counts.colours += 1;
    print(`colour: ${name}`);
    if (apply) {
      const row = await client.colour.create({
        data: { name, hex, sortOrder: nextSortOrder },
      });
      nextSortOrder += 1;
      colours.set(key, row);
    }
  }

  for (const model of models) {
    const existing = existingById.get(model.id);
    if (existing?.archivedAt) {
      print(`archived, left as it is: ${model.name} (${model.source})`);
      continue;
    }
    const variants = model.variants.flatMap(({ size, quantity }) => {
      const value = size === null ? undefined : sizeFromLabel(size);
      return value && quantity !== null
        ? [
            {
              ...value,
              // The order a new size starts at in the forms.
              sortOrder: sizeValueRank(value.sizeType, value.sizeValue),
              totalQty: quantity,
              availableQty: quantity,
            },
          ]
        : [];
    });
    // Sizes are added only with a new article: a size missing from an existing
    // one may have been corrected in the app, and adding it again would count
    // the same pieces twice.
    if (existing) {
      const present = new Set(existing.variants.map((v) => v.sizeValue));
      for (const { sizeType, sizeValue } of variants) {
        if (existing.stockByColour) {
          // An article that counts by colour never gets a colourless size, from
          // the import or anywhere else (docs/DECISIONS.md, 079): every size is
          // reported, the count per colour is done in the app.
          print(
            `not added, counts stock by colour, check in the app: ${sizeValueLabel(sizeType, sizeValue)} of ${model.name} (${model.source})`,
          );
        } else if (!present.has(sizeValue)) {
          print(
            `not added, check in the app: ${sizeValueLabel(sizeType, sizeValue)} of ${model.name} (${model.source})`,
          );
        }
      }
    }
    const addsPhoto = model.photo !== null && !existing?.photoKey;
    counts.articles += existing ? 0 : 1;
    counts.sizes += existing ? 0 : variants.length;
    counts.photos += addsPhoto ? 1 : 0;
    if (existing && !addsPhoto) {
      continue;
    }
    print(
      existing
        ? `photo: ${model.name} (${model.source})`
        : `create: ${model.name} (${model.source}), ${variants.length} size(s)${addsPhoto ? ", photo" : ""}`,
    );
    if (!apply) {
      continue;
    }

    if (!existing) {
      // One write: an article never exists without its sizes and colours.
      await client.articleModel.create({
        data: {
          id: model.id,
          name: model.name,
          categoryId: categories.get(fold(model.category))?.id ?? "",
          colours: {
            create: [...new Set(model.colours.map(fold))].map((key) => ({
              colourId: colours.get(key)?.id ?? "",
            })),
          },
          variants: { create: variants },
        },
        // Without the legacy category column (docs/DECISIONS.md, 083).
        select: { id: true },
      });
    }

    if (addsPhoto && model.photo !== null) {
      // The same treatment as an upload (docs/DECISIONS.md, 032).
      const prepared = await preparePhoto(
        photos.get(model.photo) ?? new Uint8Array(),
      );
      if (prepared.status === "ok") {
        await saveModelPhoto(client, storage, {
          articleModelId: model.id,
          photo: prepared.photo,
        });
      } else {
        counts.photos -= 1;
        failedPhotos.push(`${model.source}: photo ${prepared.status}.`);
      }
    }
  }

  failedPhotos.forEach(print);
  data.models
    .filter((model) => model.skip !== undefined)
    .forEach((model) => {
      print(`left out: ${model.name} (${model.source}): ${model.skip}`);
    });
  data.leftOut.forEach(({ source, reason }) => {
    print(`left out: ${source}: ${reason}`);
  });
  print(
    `${apply ? "Added" : "Dry run, would add"}: ${counts.articles} article(s), ${counts.sizes} size(s), ${counts.photos} photo(s), ${counts.colours} colour(s).`,
  );
  return { status: "done" as const, counts, failedPhotos };
}
