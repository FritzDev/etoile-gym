// `pnpm inventory:extract <file.pdf>...`, run by hand on a Mac: turns the
// inventory PDFs into import/inventory.json and import/photos/, for review.
// Nothing under import/ is ever committed. Logic: src/lib/inventory-import/.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  buildDataFile,
  categoryFromFileName,
  type Source,
} from "../src/lib/inventory-import/parse.ts";

const dataFile = "import/inventory.json";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const pdfs = process.argv.slice(2);
if (pdfs.length === 0) {
  stop("Usage: pnpm inventory:extract <file.pdf>...");
}
// The file holds the articles' ids and your corrections: a new extraction
// would lose both, and loading it would add every article a second time.
if (existsSync(dataFile)) {
  stop(`${dataFile} exists and is never overwritten. Move it away first.`);
}

mkdirSync("import/photos", { recursive: true });
// An older data file may still point to these photos, by the same names.
if (readdirSync("import/photos").length > 0) {
  stop("import/photos is not empty. Move it away first.");
}
const work = mkdtempSync(join(tmpdir(), "inventory-"));
try {
  const reader = join(work, "read-pdf");
  execFileSync(
    "swiftc",
    ["-O", "scripts/inventory-read-pdf.swift", "-o", reader],
    { stdio: "inherit" },
  );
  const sources: Source[] = pdfs.map((pdf, index) => {
    const file = basename(pdf, ".pdf");
    const category = categoryFromFileName(file);
    if (!category) {
      stop(`No category in the file name: ${file}`);
    }
    const raw = join(work, `${index}.json`);
    execFileSync(reader, [pdf, raw, "import/photos", `file${index + 1}`]);
    return { file, category, pages: JSON.parse(readFileSync(raw, "utf8")) };
  });
  const data = buildDataFile(sources, randomUUID);
  writeFileSync(dataFile, `${JSON.stringify(data, null, 2)}\n`);
  const flagged = data.models.filter((model) => model.review?.length);
  console.log(
    `${data.models.length} articles written to ${dataFile}, ${flagged.length} with review notes, ${data.leftOut.length} pages left out.`,
  );
  for (const { source, name, review } of flagged) {
    console.log(`- ${source} « ${name} »: ${review?.join(" ")}`);
  }
  for (const { source, reason } of data.leftOut) {
    console.log(`- ${source}: ${reason}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
