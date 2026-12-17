// A page or an action that forgets to check access fails here. The behaviour of
// the checks is tested in session.integration.test.ts and in e2e/.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((file) => `src/${file.replaceAll("\\", "/")}`)
  .filter((file) => /\.tsx?$/.test(file))
  .filter((file) => !file.startsWith("src/generated/"))
  .filter((file) => !/\.test\.tsx?$/.test(file));

const read = (file: string) => readFileSync(file, "utf8");
// Simple on purpose: it can only remove too much, such as "//" inside a string,
// and that fails the test rather than letting a missing check pass.
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
const callsGuard = (source: string) =>
  /await (requireAccess|checkAccess)\(/.test(withoutComments(source));
const isActionFile = (file: string) => /(\/|\.)actions\.ts$/.test(file);

// What is wrong with a file of actions that must check access. It may only
// export async functions and types, so that no action can go uncounted.
function actionProblems(source: string) {
  const problems: string[] = [];
  const unexpected = source
    .split("\n")
    .filter((line) => /^export\b/.test(line))
    .filter((line) => !/^export (async function|type|interface)\b/.test(line));
  if (unexpected.length > 0) {
    problems.push(`unexpected export: ${unexpected.join(" | ")}`);
  }
  const actions = source.split(/^export async function /m).slice(1);
  if (actions.length === 0) {
    problems.push("no exported action");
  }
  if (actions.some((action) => !callsGuard(action))) {
    problems.push("an action skips the check");
  }
  return problems;
}

// Reachable without signing in, on purpose. Adding a line here is a decision.
const publicPages = [
  "src/app/(auth)/activate/page.tsx",
  "src/app/(auth)/sign-in/page.tsx",
  // Only redirects.
  "src/app/page.tsx",
];
const publicActions = [
  // The single-use token of the activation link is the permission.
  "src/app/(auth)/activate/actions.ts",
];

describe("pages", () => {
  const pages = files.filter((file) => file.endsWith("/page.tsx"));
  const protectedPages = pages.filter((file) => !publicPages.includes(file));

  test("are public only when listed here", () => {
    expect(pages).toEqual(expect.arrayContaining(publicPages));
    for (const page of protectedPages) {
      expect(page.startsWith("src/app/portal/"), page).toBe(true);
    }
  });

  test.each(protectedPages)("%s checks access itself", (page) => {
    expect(callsGuard(read(page))).toBe(true);
  });

  test("the admin area requires the admin role", () => {
    const admin = protectedPages.filter((page) =>
      page.startsWith("src/app/portal/manage/"),
    );

    expect(admin.length).toBeGreaterThan(0);
    for (const page of admin) {
      expect(read(page)).toContain('await requireAccess("ADMIN")');
    }
  });
});

describe("callsGuard", () => {
  test("sees a real check", () => {
    expect(callsGuard('const user = await requireAccess("COACH");')).toBe(true);
  });

  test.each([
    '// await requireAccess("ADMIN");',
    '/* await requireAccess("ADMIN"); */',
    '  doSomething(); // then await checkAccess("ADMIN")',
  ])("ignores a commented-out check: %s", (source) => {
    expect(callsGuard(source)).toBe(false);
  });
});

describe("Server Actions", () => {
  test('live in actions files, where "use server" and coverage are expected', () => {
    for (const file of files) {
      if (/^\s*["']use server["']/m.test(read(file))) {
        expect(isActionFile(file), file).toBe(true);
      }
    }
  });

  test("check access, except those listed here", () => {
    const actions = files.filter(isActionFile);

    expect(actions).toEqual(expect.arrayContaining(publicActions));
    for (const file of actions.filter((f) => !publicActions.includes(f))) {
      expect(actionProblems(read(file)), file).toEqual([]);
    }
  });

  test("of the admin area require the admin role", () => {
    const admin = files
      .filter(isActionFile)
      .filter((file) => file.startsWith("src/app/portal/manage/"));

    expect(admin.length).toBeGreaterThan(0);
    for (const file of admin) {
      const source = withoutComments(read(file));
      expect(source, file).not.toMatch(/(requireAccess|checkAccess)\("COACH"/);
      const actions = source.split(/^export async function /m).slice(1);
      for (const action of actions) {
        expect(action, file).toMatch(
          /await (requireAccess|checkAccess)\("ADMIN"\)/,
        );
      }
    }
  });
});

// The check itself is checked: it must not accept an unguarded action.
describe("actionProblems", () => {
  const guard = 'await requireAccess("ADMIN");';
  const guarded = `export async function a() {\n  ${guard}\n}\n`;

  test("accepts types and functions that each check access", () => {
    const source = `"use server";\nexport type A = string;\n${guarded}${guarded}`;

    expect(actionProblems(source)).toEqual([]);
  });

  test.each([
    ["a function without a check", "export async function a() {}\n"],
    ["one check for two functions", `${guarded}export async function b() {}\n`],
    [
      "a check in only one of two functions",
      `export async function a() {\n  ${guard}\n  ${guard}\n}\nexport async function b() {}\n`,
    ],
    ["an arrow function", "export const a = async () => {};\n"],
    ["a re-export", `${guarded}export { b } from "./b";\n`],
    ["a default export", `${guarded}export default a;\n`],
    ["no action at all", '"use server";\n'],
    [
      "a check in a line comment",
      `export async function a() {\n  // ${guard}\n}\n`,
    ],
    [
      "a check in a block comment",
      `export async function a() {\n  /*\n  ${guard}\n  */\n}\n`,
    ],
  ])("refuses %s", (_case, source) => {
    expect(actionProblems(source)).not.toEqual([]);
  });
});

describe("Route Handlers", () => {
  // The authentication library needs its own endpoint. The two health routes
  // are public on purpose for uptime checks: they show no version,
  // configuration or personal data (docs/DEPLOYMENT.md). The photo route
  // serves a private bucket and must check access itself.
  const publicRoutes = [
    "src/app/api/auth/[...all]/route.ts",
    "src/app/api/health/database/route.ts",
    "src/app/api/health/route.ts",
  ];
  const guardedRoutes = ["src/app/api/photos/[key]/[size]/route.ts"];
  const routes = files.filter((file) => file.endsWith("/route.ts"));

  test("are the ones listed here, and no other", () => {
    expect(routes.sort()).toEqual([...publicRoutes, ...guardedRoutes].sort());
  });

  test.each(guardedRoutes)("%s checks access itself", (route) => {
    expect(callsGuard(read(route))).toBe(true);
  });
});
