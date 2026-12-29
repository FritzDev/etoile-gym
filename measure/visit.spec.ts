// What one visit costs: database queries, bytes returned by the database,
// requests to the app's functions and photo bytes (docs/DEPLOYMENT.md,
// "Measuring a visit"). It measures; it asserts only that the measure is sound.
import { mkdirSync, writeFileSync } from "node:fs";
import {
  type BrowserContext,
  devices,
  type Page,
  type Request,
} from "@playwright/test";
import { expect, fillSignIn, test } from "../e2e/support/test.ts";
import { databaseProxy } from "./database-proxy.ts";
import { addInventedCatalogue, articleCount } from "./invented-catalogue.ts";
import { type Counts, startCountingProxy } from "./wire-counter.ts";

type Proxy = Awaited<ReturnType<typeof startCountingProxy>>;

// Chrome's "Slow 4G" preset, on the narrowest phone the app supports, with a
// processor four times slower than this computer's.
const phone = { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } };
const network = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1.6 * 1000 * 1000 * 0.9) / 8,
  uploadThroughput: (750 * 1000 * 0.9) / 8,
};
const cpuSlowdown = 4;

// A step is over once neither the browser nor the database has moved for this
// long.
const quietMs = 3_000;

type Sent = { request: Request; cached: boolean };

type Measure = {
  queries: number;
  databaseBytes: number;
  sessionLookups: number;
  pageRequests: number;
  prefetchRequests: number;
  photoRequests: number;
  photosFromCache: number;
  photoBytes: number;
};

const isPhoto = (url: string) =>
  new URL(url).pathname.startsWith("/api/photos/");
const isPrefetch = (request: Request) =>
  "next-router-prefetch" in request.headers();

// Each statement's text is sent again each time it runs, so each read of the
// session table is one lookup.
function sessionLookups({ sql }: Counts) {
  return sql.filter((text) => /^SELECT .*FROM "public"\."Session"/s.test(text))
    .length;
}

async function openPhonePage(context: BrowserContext) {
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", network);
  await session.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
  // The requests the browser answered from its own cache.
  const fromCache = new Set<string>();
  const urls = new Map<string, string>();
  session.on("Network.requestWillBeSent", (event) =>
    urls.set(event.requestId, event.request.url),
  );
  session.on("Network.requestServedFromCache", (event) => {
    fromCache.add(urls.get(event.requestId) ?? "");
  });
  session.on("Network.responseReceived", (event) => {
    if (event.response.fromDiskCache) {
      fromCache.add(event.response.url);
    }
  });
  return { page, fromCache };
}

// Waits until the database has had nothing to do for `quietMs`.
async function databaseQuiet(proxy: Proxy) {
  await expect
    .poll(() => proxy.idleMs() > quietMs, { timeout: 120_000 })
    .toBe(true);
}

// Runs one step of a visit and counts it, from its first request to quiet.
async function measure(
  proxy: Proxy,
  { page, fromCache }: Awaited<ReturnType<typeof openPhonePage>>,
  step: (page: Page) => Promise<void>,
) {
  const sent: Sent[] = [];
  let pending = 0;
  let lastRequest = Date.now();
  const onRequest = (request: Request) => {
    sent.push({ request, cached: false });
    pending += 1;
    lastRequest = Date.now();
  };
  const onDone = () => {
    pending -= 1;
    lastRequest = Date.now();
  };
  // What came before, such as the sign-in's home page, is not this step's.
  await databaseQuiet(proxy);
  proxy.take();
  fromCache.clear();
  page.on("request", onRequest);
  page.on("requestfinished", onDone);
  page.on("requestfailed", onDone);

  await step(page);
  await expect
    .poll(
      () =>
        pending <= 0 &&
        proxy.idleMs() > quietMs &&
        Date.now() - lastRequest > quietMs,
      { timeout: 120_000 },
    )
    .toBe(true);

  page.off("request", onRequest);
  page.off("requestfinished", onDone);
  page.off("requestfailed", onDone);
  const database = proxy.take();

  const measured: Measure = {
    queries: database.queries,
    databaseBytes: database.bytes,
    sessionLookups: sessionLookups(database),
    pageRequests: 0,
    prefetchRequests: 0,
    photoRequests: 0,
    photosFromCache: 0,
    photoBytes: 0,
  };
  const prefetches: Request[] = [];
  for (const { request } of sent) {
    const url = request.url();
    // Built files are served without a function.
    if (new URL(url).pathname.startsWith("/_next/")) {
      continue;
    }
    if (isPhoto(url)) {
      if (fromCache.has(url)) {
        measured.photosFromCache += 1;
        continue;
      }
      const response = await request.response();
      measured.photoRequests += 1;
      measured.photoBytes += (await response?.body())?.byteLength ?? 0;
    } else if (isPrefetch(request)) {
      measured.prefetchRequests += 1;
      prefetches.push(request);
    } else if (!url.endsWith(".ico")) {
      measured.pageRequests += 1;
    }
  }
  return { measured, prefetches, database };
}

// Every card's photo is lazy: scroll until each one has loaded.
async function seeWholeList(page: Page) {
  const photos = page.locator("img[data-photo='thumb']").filter({
    visible: true,
  });
  await expect(photos).toHaveCount(articleCount);
  for (let index = 0; index < articleCount; index += 1) {
    const photo = photos.nth(index);
    await photo.scrollIntoViewIfNeeded();
    await expect
      .poll(() => photo.evaluate((image: HTMLImageElement) => image.complete), {
        timeout: 30_000,
      })
      .toBe(true);
  }
}

async function seeFullPhoto(page: Page) {
  const photo = page.locator("img[data-photo='full']").filter({
    visible: true,
  });
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.complete), {
      timeout: 60_000,
    })
    .toBe(true);
}

// One request on its own, with the browser's cookies, so what the database
// does is this request's alone.
async function replay(
  proxy: Proxy,
  context: BrowserContext,
  url: string,
  headers: Record<string, string> = {},
) {
  await databaseQuiet(proxy);
  proxy.take();
  const response = await context.request.get(url, { headers });
  expect(response.status()).toBe(200);
  await response.body();
  await databaseQuiet(proxy);
  return proxy.take();
}

test("what one catalogue visit and one article screen cost", async ({
  browser,
  accounts,
}) => {
  const { port, databaseUrl } = databaseProxy();
  const proxy = await startCountingProxy({ listenPort: port, databaseUrl });
  const catalogue = await addInventedCatalogue(accounts.client);
  try {
    // Signed in once, unmeasured; each cold visit starts from its cookie, with
    // an empty cache.
    const coach = await accounts.newUser();
    await accounts.newTeam({ name: "Équipe d’exemple", coachIds: [coach.id] });
    const signInContext = await browser.newContext(phone);
    const signInPage = await signInContext.newPage();
    await signInPage.goto("/sign-in");
    await fillSignIn(signInPage, coach.email, coach.password);
    await expect(signInPage).toHaveURL("/portal");
    const storageState = await signInContext.storageState();
    await signInContext.close();
    const newContext = () => browser.newContext({ ...phone, storageState });

    const results: Record<string, Measure> = {};
    const openCatalogue = async (page: Page) => {
      await page.goto("/portal/catalogue");
      await seeWholeList(page);
    };
    const openArticle = async (page: Page) => {
      await page.goto(`/portal/catalogue/${catalogue.firstId}`);
      await seeFullPhoto(page);
    };

    const catalogueContext = await newContext();
    const cold = await measure(
      proxy,
      await openPhonePage(catalogueContext),
      openCatalogue,
    );
    results["Catalogue, cold cache"] = cold.measured;
    const warmPage = await openPhonePage(catalogueContext);
    results["Catalogue, warm cache"] = (
      await measure(proxy, warmPage, openCatalogue)
    ).measured;
    // A tap on a card, as a coach opens an article during a visit.
    results["Article tapped in the catalogue, photo not cached"] = (
      await measure(proxy, warmPage, async (page) => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByRole("link", { name: /Article d’exemple 01/ }).click();
        await seeFullPhoto(page);
      })
    ).measured;

    const articleContext = await newContext();
    results["Article screen, cold cache"] = (
      await measure(proxy, await openPhonePage(articleContext), openArticle)
    ).measured;
    results["Article screen, warm cache"] = (
      await measure(proxy, await openPhonePage(articleContext), openArticle)
    ).measured;

    // One photo request: nothing but the access check.
    const photo = await replay(
      proxy,
      articleContext,
      await warmPage.page
        .locator("img[data-photo='full']")
        .filter({ visible: true })
        .evaluate((image: HTMLImageElement) => image.src),
    );
    const lookup = {
      queries: photo.queries,
      databaseBytes: photo.bytes,
      sql: photo.sql,
    };

    // Each prefetch of the cold catalogue visit again, one at a time.
    const prefetches: {
      path: string;
      kind: string;
      queries: number;
      sessionLookups: number;
      bytes: number;
    }[] = [];
    for (const request of cold.prefetches) {
      const headers = Object.fromEntries(
        Object.entries(await request.allHeaders()).filter(
          ([name]) => name.startsWith("next-") || name === "rsc",
        ),
      );
      const counts = await replay(
        proxy,
        catalogueContext,
        request.url(),
        headers,
      );
      prefetches.push({
        path: new URL(request.url()).pathname,
        // What Next.js asked for: its prefetch level, and the segment.
        kind: `${headers["next-router-prefetch"]} ${headers["next-router-segment-prefetch"] ?? "(whole route)"}`,
        queries: counts.queries,
        sessionLookups: sessionLookups(counts),
        bytes: counts.bytes,
      });
    }

    mkdirSync("measure-output", { recursive: true });
    writeFileSync(
      "measure-output/visit.json",
      `${JSON.stringify(
        {
          results,
          lookup,
          prefetches,
          coldCatalogueSql: cold.database.sql,
        },
        null,
        2,
      )}\n`,
    );
    console.table(results);
    console.log("One photo request (a session lookup):", lookup);
    console.table(prefetches);

    expect(results["Catalogue, cold cache"]?.photoRequests).toBe(articleCount);
    expect(results["Catalogue, warm cache"]?.photoRequests).toBe(0);
    expect(results["Article screen, warm cache"]?.photoRequests).toBe(0);
    expect(lookup.queries).toBeGreaterThan(0);

    await catalogueContext.close();
    await articleContext.close();
  } finally {
    await catalogue.removePhotos();
    await proxy.stop();
  }
});
