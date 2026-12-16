// `pnpm inventory:load`, run by hand on your computer. Without --apply it is a
// dry run. Variables set in the shell win over .env: that is how production is
// loaded, on purpose (docs/DEPLOYMENT.md). Logic: src/lib/inventory-import/.
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { describeDatabase } from "../src/lib/accounts/admin-cli.ts";
import { parseDatabaseEnv, parseStorageEnv } from "../src/lib/core/env.ts";
import { describeError } from "../src/lib/core/log.ts";
import { mixedTargetRefusal } from "../src/lib/inventory-import/target.ts";

const apply = process.argv.includes("--apply");
if (process.env.CI || process.env.GITHUB_ACTIONS) {
  console.error("The inventory is never loaded from CI.");
  process.exit(1);
}
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const { DATABASE_URL } = parseDatabaseEnv(process.env);
const storageEnv = parseStorageEnv(process.env);
const database = describeDatabase(DATABASE_URL);
if (database === null) {
  console.error("DATABASE_URL cannot be shown safely. Nothing changed.");
  process.exit(1);
}
const mixed = mixedTargetRefusal(DATABASE_URL, storageEnv.STORAGE_ENDPOINT);
if (mixed) {
  console.error(`${mixed} Nothing changed.`);
  process.exit(1);
}
console.log(`Database: ${database}`);
console.log(
  `Photos:   ${new URL(storageEnv.STORAGE_ENDPOINT).host}/${storageEnv.STORAGE_BUCKET}`,
);

// Imported late, so nothing connects before the settings are checked.
const { db } = await import("../src/lib/core/db.ts");
const { createPhotoStorage } = await import("../src/lib/photos/storage.ts");
const { validateDataFile } = await import(
  "../src/lib/inventory-import/data-file.ts"
);
const { runLoad } = await import("../src/lib/inventory-import/load.ts");

try {
  const result = validateDataFile(
    JSON.parse(readFileSync("import/inventory.json", "utf8")),
  );
  if (result.status === "invalid") {
    result.errors.forEach((error) => {
      console.error(error);
    });
    console.error(`${result.errors.length} problem(s). Nothing changed.`);
    process.exitCode = 1;
  } else if (!apply || (await confirmed())) {
    const done = await runLoad({
      client: db,
      storage: createPhotoStorage({
        endpoint: storageEnv.STORAGE_ENDPOINT,
        region: storageEnv.STORAGE_REGION,
        bucket: storageEnv.STORAGE_BUCKET,
        accessKeyId: storageEnv.STORAGE_ACCESS_KEY_ID,
        secretAccessKey: storageEnv.STORAGE_SECRET_ACCESS_KEY,
      }),
      data: result.data,
      readPhoto: (name) => readFile(join("import/photos", name)),
      apply,
      print: (line) => console.log(line),
    });
    process.exitCode =
      done.status === "done" && done.failedPhotos.length === 0 ? 0 : 1;
  } else {
    console.log("Cancelled. Nothing changed.");
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`The load failed: ${describeError(error)}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

async function confirmed() {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await terminal.question('Type "yes" to write to them: ');
  terminal.close();
  return answer.trim() === "yes";
}
