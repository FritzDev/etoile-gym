// Lets a script run by Node import the app's modules, which use the "@/" alias
// of tsconfig.json. Load it with `node --import ./scripts/resolve-alias.ts`.
import { registerHooks } from "node:module";

const sources = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) {
      return nextResolve(specifier, context);
    }
    const path = specifier.slice(2).replace(/(\.ts)?$/, ".ts");
    return nextResolve(new URL(path, sources).href, context);
  },
});
