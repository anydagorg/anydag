#!/usr/bin/env node
/**
 * **The landing page in a browser** (#259): what `test/site-page.test.ts` cannot see without one.
 *
 *   npm run site:check            (Playwright's Chromium, headless; nothing else to start)
 *
 * It serves `site/` from this process on a free port and opens it in Paper and Paper Dark, with
 * scripting on and off and with reduced motion, and fails when:
 *
 * - at 1280 × 800 the headline, the sentence, the buttons or the small print is below the fold, or the
 *   app's window does not begin above it;
 * - at 390 px anything scrolls sideways, or a picture is not its phone crop;
 * - the page asks another host for anything;
 * - the theme does not follow the system, or the switch does not override it;
 * - with scripting off or reduced motion the Graph is not its still, or a recording plays;
 * - with scripting on the Graph's recording loops, or the still is not back once it has played.
 *
 * It is run by hand, like `npm run site:pictures`, and nothing in CI runs it: the fast tier has no
 * browser. Run it after changing anything in `site/`.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "site");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const file = path.join(site, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
    if (!file.startsWith(site + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    const body = fs.readFileSync(file);
    /* A video is asked for in ranges; answering the whole file with 206 is enough for Chromium. */
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    const type = TYPES[path.extname(file)] ?? "application/octet-stream";
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : body.length - 1;
      res.writeHead(206, {
        "content-type": type,
        "content-range": `bytes ${start}-${end}/${body.length}`,
        "accept-ranges": "bytes",
      });
      res.end(body.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { "content-type": type, "accept-ranges": "bytes" }).end(body);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const failures = [];
const fail = (where, what) => failures.push(`${where}: ${what}`);

async function open(browser, base, { width, height, scheme = "light", js = true, motion = "no-preference" }) {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: scheme,
    javaScriptEnabled: js,
    reducedMotion: motion,
  });
  const page = await context.newPage();
  const foreign = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(base)) foreign.push(request.url());
  });
  await page.goto(base, { waitUntil: "networkidle" });
  return { context, page, foreign };
}

/** Scroll the whole page so every lazy picture loads, then go back to the top. */
async function walk(page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(40);
  }
  await page.waitForLoadState("networkidle");
}

async function firstScreen(browser, base) {
  const where = "1280 × 800";
  const { context, page, foreign } = await open(browser, base, { width: 1280, height: 800 });
  const boxes = await page.evaluate(() =>
    Object.fromEntries(
      [
        ["headline", "h1"],
        ["sentence", ".hero .lede"],
        ["buttons", ".hero .downloads"],
        ["small print", ".hero .fine"],
        ["window", ".shot--window"],
      ].map(([name, selector]) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return [name, box ? { top: box.top, bottom: box.bottom } : null];
      }),
    ),
  );
  for (const name of ["headline", "sentence", "buttons", "small print"]) {
    if (!boxes[name] || boxes[name].bottom > 800)
      fail(where, `the ${name} is not above the fold (${JSON.stringify(boxes[name])})`);
  }
  if (!boxes.window || boxes.window.top >= 800 - 120)
    fail(where, `the app's window does not begin above the fold (${JSON.stringify(boxes.window)})`);
  await walk(page);
  if (foreign.length) fail(where, `asked another host for ${foreign.join(", ")}`);
  await context.close();
}

async function phone(browser, base, scheme) {
  const where = `390 px, ${scheme}`;
  const { context, page, foreign } = await open(browser, base, { width: 390, height: 844, scheme });
  await walk(page);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (sideways > 0) fail(where, `the page scrolls ${sideways} px sideways`);
  const pictures = await page.evaluate(() =>
    [...document.querySelectorAll("picture img")]
      .filter((img) => img.getBoundingClientRect().width > 0)
      .map((img) => ({ src: img.currentSrc, width: img.getBoundingClientRect().width })),
  );
  if (!pictures.length) fail(where, "no picture is shown");
  for (const { src, width } of pictures) {
    if (!/-phone\.webp$/.test(src)) fail(where, `${src} is not a phone crop`);
    if (width > 390) fail(where, `${src} is ${width} px wide`);
    const theme = scheme === "dark" ? "paper-dark" : "paper";
    if (/graph-/.test(src) || /window-again/.test(src)) continue;
    if (!src.includes(`-${theme}-`)) fail(where, `${src} is not in ${theme}`);
  }
  if (foreign.length) fail(where, `asked another host for ${foreign.join(", ")}`);
  await context.close();
}

/** One theme, with scripting on or off: the ground, and every framed picture in the right theme. */
async function theme(browser, base, scheme, js) {
  const where = `${scheme}, scripting ${js ? "on" : "off"}`;
  const { context, page } = await open(browser, base, { width: 1440, height: 900, scheme, js });
  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const want = scheme === "dark" ? "rgb(32, 34, 38)" : "rgb(251, 248, 243)";
  if (ground !== want) fail(where, `the ground is ${ground}, not ${want}`);
  await walk(page);
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll(".shot img")].filter((img) => img.checkVisibility()).map((img) => img.currentSrc),
  );
  const own = scheme === "dark" ? "-paper-dark-" : "-paper-desktop";
  const other = scheme === "dark" ? "-paper-desktop" : "-paper-dark-";
  /* Eight in frames; the ninth, the Graph, is on its field. */
  if (shown.length !== 8) fail(where, `${shown.length} framed pictures shown, want 8`);
  /* The window under the download is the app in the other theme (L5.0). */
  const wrong = shown.filter((src) => !src.includes(src.includes("window-again") ? other : own));
  for (const src of wrong) fail(where, `${src} is not in the theme it should be`);
  await context.close();
}

async function themes(browser, base) {
  for (const scheme of ["light", "dark"]) {
    for (const js of [true, false]) await theme(browser, base, scheme, js);
  }
  /* The switch overrides the system, and the choice holds on the next visit. */
  const { context, page } = await open(browser, base, { width: 1440, height: 900, scheme: "light" });
  await page.click(".theme");
  const after = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.reload({ waitUntil: "networkidle" });
  const kept = await page.evaluate(() => document.documentElement.dataset.theme);
  if (after !== "dark" || kept !== "dark") fail("the switch", `took a light system to ${after}, then ${kept} on reload`);
  await context.close();
}

async function graph(browser, base) {
  for (const [where, options] of [
    ["scripting off", { js: false }],
    ["reduced motion", { motion: "reduce" }],
  ]) {
    const { context, page } = await open(browser, base, { width: 1440, height: 900, ...options });
    await page.evaluate(() => document.querySelector("#connect")?.scrollIntoView());
    await page.waitForTimeout(1500);
    const state = await page.evaluate(() => ({
      video: document.querySelectorAll("video").length,
      still: document.querySelector(".graph img")?.checkVisibility({ visibilityProperty: true }),
    }));
    if (state.video) fail(where, "a recording is on the page");
    if (!state.still) fail(where, "the Graph's still is not shown");
    await context.close();
  }

  const where = "the Graph's recording";
  const { context, page } = await open(browser, base, { width: 1440, height: 900 });
  await page.evaluate(() => document.querySelector("#connect")?.scrollIntoView());
  await page.waitForSelector(".graph video", { timeout: 5000 }).catch(() => fail(where, "did not start in view"));
  const loop = await page.evaluate(() => document.querySelector(".graph video")?.loop);
  if (loop) fail(where, "loops");
  await page
    .waitForFunction(() => !document.querySelector(".graph video"), null, { timeout: 15000 })
    .catch(() => fail(where, "never ended"));
  const still = await page.evaluate(() => document.querySelector(".graph img")?.checkVisibility({ visibilityProperty: true }));
  if (!still) fail(where, "the still is not back once it has played");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => document.querySelector("#connect")?.scrollIntoView());
  await page.waitForTimeout(1000);
  if (await page.evaluate(() => document.querySelectorAll("video").length)) fail(where, "played a second time");
  await context.close();
}

const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/`;
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch();
try {
  await firstScreen(browser, base);
  await phone(browser, base, "light");
  await phone(browser, base, "dark");
  await themes(browser, base);
  await graph(browser, base);
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  for (const line of failures) console.error(line);
  process.exit(1);
}
console.log("site: the first screen, 390 px, both themes, scripting off, reduced motion and the Graph are as agreed.");
