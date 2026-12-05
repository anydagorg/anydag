#!/usr/bin/env node
/**
 * **The landing page's pictures** (#706): the app, run on the two showcase vaults, drawn into
 * `site/assets/pictures/` — nine pictures, each in Paper and Paper Dark and in a desktop and a phone
 * crop, the Graph on the accent field, and a few seconds of the Graph coming to rest.
 *
 *     npm run site:pictures                       everything, in Playwright's image
 *     npm run site:pictures -- --only note,graph  some of them
 *     npm run site:pictures -- --local            on this machine's browser: a look, never a commit
 *
 * Run by hand, its output committed; not part of CI. Decisions L1.2, L4.0 and L5.0 to L5.2 under
 * *The landing page* in `docs/design-refresh/DECISIONS.md` say what is drawn; `site/README.md` says
 * how to redraw it.
 *
 * **In the pinned Playwright image**, as the screenshots of the suite are (`scripts/e2e-docker.sh`):
 * the same Chromium, fonts and rasteriser on every machine, so a second run gives the same bytes. The
 * script starts the image itself, with the repository at `/work` and the suite's `node_modules`
 * volume, and runs again inside it; `--local` skips that.
 *
 * **What each run starts from.** The page and the server are built, the two vaults are copied out of
 * `docs/showcase/` into a temporary folder (every file's time set to one instant, so *edited* reads
 * the same on every checkout, each vault given a fixed id, which the window's vault mark takes its
 * hue from, and nothing the app writes lands in the repository), and a server is
 * started on them with a home of its own. The page's clock is Thursday 12 November 2026, 10:00 UTC,
 * the day the vaults are written for (`docs/showcase/README.md`).
 *
 * **Every picture is a page at its real size.** A crop is a viewport of that size at a device scale
 * of 2, never a larger capture shrunk, so text in a picture is the app's own size; the phone crop is a
 * second, narrower viewport of the same page, which the app lays out for that width.
 *
 * **It reads no preference.** A page that can be drawn without the window is opened with
 * `?snapshot=1`. Three need the window or a choice only the window makes — the app's window twice,
 * and the tasks as a board — and before each of those the home's tabs and settings are put back as
 * the server started them, so nothing one picture did reaches the next. A board is drawn once
 * `data-dag-ready` says every item is laid out; a page without a board waits for its own content.
 *
 * **The Graph on the field** is the one picture that is not a theme: white marks on Paper's accent,
 * kinds not shown, a hub told by size (L5.1). Its two colours are {@link FIELD} here, handed to the
 * page as `?snapshot=1&field=&marks=` (`onField` in `src/ui/graph/look.ts`), which paints the files and
 * links; the stage behind them and the page's controls are set by a style this script adds. The
 * field is the same in both themes, so the Graph is one picture per crop. The simulation is
 * deterministic (`docs/architecture/graph-simulation.md`), so the still, taken with reduced motion
 * once it rests, is the same every run; the recording is a capture of real frames, and only its
 * timing can differ by a frame between runs.
 *
 * Exit codes: 0 done · 1 a picture failed or the server never answered · 2 a wrong argument.
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { authed, enter, signIn } from "./session.mjs";
import { launch } from "./tidy.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The Graph's field: Paper's accent, and the marks drawn on it (L5.1). The palette is this script's. */
const FIELD = { field: "235edf", marks: "ffffff" };

/** The day the vaults are written for, and the one instant every copied file was last changed. */
const CLOCK = "2026-11-12T10:00:00Z";
const MTIME = new Date("2026-11-11T16:00:00Z");

const THEMES = ["paper", "paper-dark"];
const SCALE = 2;
/** WebP quality: text at a device scale of 2 stays sharp, and a picture weighs a fifth of its PNG. */
const QUALITY = 0.86;
/** How many notches the phone crop of the window pinches out from 100 %: to 71 %, the map's words near 11 px. */
const PINCH = 2;
/** The recording's longest run, should the Graph never say it rests. */
const RECORD_MS = 12_000;

const VAULTS = {
  study: path.join(root, "docs/showcase/study/My notebook"),
  engineering: path.join(root, "docs/showcase/engineering/Platform team"),
};
/**
 * Each copy's vault id, written before the server opens it. A vault's id is minted at random the
 * first time it is opened, and the window draws the vault's mark in a hue taken from it, so without
 * these the mark changed colour from one run to the next.
 */
const VAULT_IDS = { study: "mynbk00003", engineering: "ptfrm00001" };

/** Styles a picture adds to the page: no caret and no scrollbar, which are the browser's, not the app's. */
const QUIET = `*{caret-color:transparent!important}::-webkit-scrollbar{display:none}*{scrollbar-width:none!important}`;
/** The Graph on its field: the stage is the field, and nothing but the graph is drawn on it. */
const ON_FIELD = `.dag-graph__stage{background:#${FIELD.field}!important}
.dag-graph__find,.dag-graph__panel,.dag-graph__hint,.dag-graph__labels,.dag-zoombar,.dag-graph__empty{display:none!important}`;

const q = (o) => `/?${new URLSearchParams(o)}`;

/**
 * The nine pictures. `size` is each crop's viewport in CSS px; `theme: false` is one picture for
 * both themes; `window: true` opens the page with the window round it. `ready` waits for what the
 * picture shows, `prepare` brings the page there, and `region` names the element a picture is clipped
 * to when it is not the whole viewport.
 */
const PICTURES = [
  {
    name: "window",
    vault: "study",
    window: true,
    url: () => q({ board: "Learning/Map of learning" }),
    size: { desktop: [1200, 760], phone: [358, 700] },
    ready: board,
    prepare: frameBoard,
  },
  {
    name: "window-again",
    vault: "study",
    window: true,
    url: () => q({ board: "Learning/Map of learning" }),
    size: { desktop: [1200, 520], phone: [358, 520] },
    ready: board,
    prepare: frameBoard,
  },
  {
    name: "note",
    vault: "study",
    url: () => q({ note: "Learning/How memory works", snapshot: "1" }),
    size: { desktop: [1200, 440], phone: [358, 330] },
    ready: board,
  },
  {
    name: "graph",
    vault: "study",
    theme: false,
    url: () => q({ graph: "1", snapshot: "1", ...FIELD }),
    style: ON_FIELD,
    size: { desktop: [1920, 620], phone: [390, 420] },
    ready: (page) => page.locator('[data-dag-graph="rest"]').waitFor({ timeout: 60_000 }),
  },
  {
    name: "erd",
    vault: "engineering",
    url: () => q({ board: "Documents and sign-in", snapshot: "1" }),
    item: "model",
    ready: board,
  },
  {
    name: "quiz",
    vault: "study",
    window: true,
    url: () => q({ quiz: "Learning/Memory basics", run: "1" }),
    size: { desktop: [720, 520], phone: [358, 640] },
    region: ".dag-run",
    ready: (page) => page.getByText("Question 1 of 8").waitFor(),
    prepare: answerQuestionTwo,
  },
  {
    name: "tasks",
    vault: "engineering",
    window: true,
    url: () => q({ tasks: "1" }),
    size: { desktop: [1200, 640], phone: [358, 600] },
    region: "[data-dag-tasks]",
    ready: (page) => page.locator("[data-dag-tasks]").waitFor(),
    prepare: tasksAsBoard,
  },
  {
    name: "week",
    vault: "engineering",
    /* The week, Monday 9 to Sunday 15. At a phone's width seven days do not fit and their headings
       run into one another, so the phone crop is the calendar's own narrower view: three days. */
    url: (crop) =>
      q(
        crop === "phone"
          ? { calendar: "days", days: "3", date: "2026-11-11", snapshot: "1" }
          : { calendar: "week", date: "2026-11-12", snapshot: "1" },
      ),
    size: { desktop: [900, 640], phone: [358, 560] },
    ready: (page) => page.getByText("Sprint review").first().waitFor(),
  },
  {
    name: "sequence",
    vault: "engineering",
    url: () => q({ board: "Documents and sign-in", snapshot: "1" }),
    item: "signin",
    ready: board,
  },
];

/* ---- waiting and preparing ------------------------------------------------------------------- */

async function board(page) {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 60_000 });
}

/**
 * On a phone the board's fit is 13 %, a speck. The phone crop draws the mind map from its top left
 * at 71 % instead: the zoom figure sets 100 %, a pinch (a wheel with Ctrl held, as a
 * trackpad sends it) zooms out about the middle, and the layer is parked at that zoom as
 * `snapshot.mjs --item` parks it.
 */
async function frameBoard(page, crop) {
  if (crop !== "phone") return;
  await page.locator(".dag-zoombar button", { hasText: "%" }).first().click();
  await page.waitForTimeout(300);
  const view = page.viewportSize();
  await page.mouse.move(view.width / 2, view.height / 2);
  await page.keyboard.down("Control");
  for (let i = 0; i < PINCH; i++) await page.mouse.wheel(0, 240);
  await page.keyboard.up("Control");
  await page.waitForTimeout(300);
  /* The map's root is at its left, half way down: the crop starts there. */
  await page.evaluate(() => {
    const el = document.querySelector('[data-dag-item="anything"]');
    const layer = document.querySelector(".dag-layer");
    const glass = layer.parentElement.getBoundingClientRect();
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    const k = new DOMMatrixReadOnly(getComputedStyle(layer).transform).a || 1;
    layer.style.transformOrigin = "0 0";
    layer.style.transform = `translate(${16 - m.e * k}px, ${glass.height / 2 - (m.f + el.offsetHeight / 2) * k}px) scale(${k})`;
  });
  await page.waitForTimeout(200);
  /* The press on the zoom figure leaves it focused, and a ring round it is no part of the picture. */
  await blur(page);
}

const blur = (page) => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());

/** The window's sidebar put away, where it is drawn: the picture is the page, not the window round it. */
async function alone(page) {
  const hide = page.getByRole("button", { name: "Hide the sidebar" });
  if (await hide.isVisible().catch(() => false)) await hide.click();
  await blur(page);
}

/** Question 2 of *Memory basics*, answered right, with its explanation (`SECTIONS.md`, Remember). */
async function answerQuestionTwo(page) {
  await alone(page);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByText("Question 2 of 8").waitFor();
  await page.getByText("Spaced repetition", { exact: true }).click();
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByText("Each review flattens the forgetting curve").waitFor();
  await blur(page);
}

/**
 * The tasks as a board, with the sidebar put away: the picture is the page, not the window. On a
 * phone the columns are one under another, and the crop starts at *Todo*, as the drawing's board
 * does: Inbox and Backlog above it hold one task each.
 */
async function tasksAsBoard(page, crop) {
  await page.locator('[data-dag-tasks-layout="board"]').click();
  await page.locator('[data-dag-tasks="board"]').waitFor();
  await alone(page);
  if (crop === "phone") {
    await page.locator('[data-dag-tasks-column="todo"]').evaluate((el) => {
      let box = el.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)))
        box = box.parentElement;
      if (!box) return;
      /* Below the filter bar, which sticks to the top of what scrolls. */
      const under = [...box.querySelectorAll("*")]
        .filter((e) => getComputedStyle(e).position === "sticky")
        .reduce((y, e) => Math.max(y, e.getBoundingClientRect().bottom), box.getBoundingClientRect().top);
      box.scrollTop += el.getBoundingClientRect().top - under - 12;
    });
    await page.waitForTimeout(200);
  }
}

/* ---- the run ---------------------------------------------------------------------------------- */

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(`usage: npm run site:pictures [-- --only <name,…>] [--local] [--out <dir>]
  --only    some pictures: ${PICTURES.map((p) => p.name).join(", ")}, graph-settling
  --local   run on this machine rather than in Playwright's image (a look, not a picture to commit)
  --out     where to write (default site/assets/pictures)
  --no-build  draw with the page and server already built`);
  process.exit(0);
}
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = opt("--only")?.split(",").filter(Boolean) ?? null;
const known = new Set([...PICTURES.map((p) => p.name), "graph-settling"]);
for (const n of only ?? []) {
  if (!known.has(n)) {
    console.error(`site:pictures: no picture is called \`${n}\` — ${[...known].join(", ")}`);
    process.exit(2);
  }
}
const out = path.resolve(root, opt("--out") ?? "site/assets/pictures");
const local = args.includes("--local");

if (!local && process.env.ANYDAG_PICTURES_IN_IMAGE !== "1") process.exit(inImage(args));

/**
 * This script again, inside the pinned image, as `scripts/e2e-docker.sh` runs the suite: the same
 * image, the repository at `/work`, the container as the host's user, and the suite's own
 * `node_modules` volume, installed once per lockfile.
 */
function inImage(argv) {
  const has = spawnSync("docker", ["info"], { stdio: "ignore" });
  if (has.error || has.status !== 0) {
    console.error(
      "site:pictures: docker is not answering — the pictures are drawn in Playwright's image (or pass --local for a look)",
    );
    return 1;
  }
  const image =
    process.env.ANYDAG_E2E_IMAGE ??
    spawnSync("bash", ["-c", ". scripts/e2e-lib.sh && e2e_image"], { cwd: root, encoding: "utf8" }).stdout.trim();
  const user = `${process.getuid()}:${process.getgid()}`;
  const key = crypto.createHash("sha1").update(root).digest("hex").slice(0, 8);
  const modules = `anydag-e2e-modules-${key}`;
  const cache = "anydag-e2e-npm-cache";
  if (spawnSync("docker", ["image", "inspect", image], { stdio: "ignore" }).status !== 0) {
    console.error(`site:pictures: pulling ${image}`);
    spawnSync("docker", ["pull", image], { stdio: "inherit" });
  }
  for (const v of [modules, cache]) {
    if (spawnSync("docker", ["volume", "inspect", v], { stdio: "ignore" }).status !== 0) {
      spawnSync("docker", ["volume", "create", v], { stdio: "ignore" });
      spawnSync("docker", ["run", "--rm", "--user", "0", "-v", `${v}:/v`, "--entrypoint", "chown", image, user, "/v"], {
        stdio: "inherit",
      });
    }
  }
  fs.mkdirSync(path.join(root, "node_modules"), { recursive: true });
  console.error(`\n— the pictures in ${image}, as ${user}`);
  const inner = `mkdir -p "$HOME"
want="$(sha1sum package-lock.json | cut -d" " -f1)-$(node -v)"
if [ "$(cat node_modules/.e2e-lock 2>/dev/null || true)" != "$want" ]; then
  echo "site:pictures: installing dependencies in the container (node $(node -v))" >&2
  npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
  echo "$want" > node_modules/.e2e-lock
fi
exec node scripts/site-pictures.mjs "$@"`;
  const run = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--init",
      "--ipc=host",
      "--name",
      `anydag-pictures-${process.pid}`,
      "--user",
      user,
      "-v",
      `${root}:/work`,
      "-v",
      `${modules}:/work/node_modules`,
      "-v",
      `${cache}:/npm-cache`,
      "-w",
      "/work",
      "-e",
      "HOME=/tmp/pictures-home",
      "-e",
      "npm_config_cache=/npm-cache",
      "-e",
      "ELECTRON_SKIP_BINARY_DOWNLOAD=1",
      "-e",
      "ANYDAG_PICTURES_IN_IMAGE=1",
      image,
      "bash",
      "-euo",
      "pipefail",
      "-c",
      inner,
      "_",
      ...argv,
    ],
    { stdio: "inherit" },
  );
  return run.status ?? 1;
}

/** The page and the server, built from this checkout: a picture of the code as it is. */
function build() {
  for (const [what, cmd] of [
    ["the page", ["node_modules/.bin/vite", "build", "--logLevel", "warn"]],
    ["the server", ["node", "server/build.mjs"]],
  ]) {
    console.error(`site:pictures: building ${what}`);
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
    if (r.status !== 0) throw new Error(`could not build ${what}`);
  }
}

/**
 * A vault copied into `dir`, every file and folder dated {@link MTIME}, with none of the app's own
 * state but the vault's id.
 */
function copyVault(from, dir, id) {
  const to = path.join(dir, path.basename(from));
  fs.cpSync(from, to, { recursive: true, filter: (src) => path.basename(src) !== ".anydag" });
  fs.mkdirSync(path.join(to, ".anydag"));
  fs.writeFileSync(path.join(to, ".anydag", "vault.json"), `${JSON.stringify({ id }, null, 1)}\n`);
  const date = (p) => {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const at = path.join(p, e.name);
      if (e.isDirectory()) date(at);
      fs.utimesSync(at, MTIME, MTIME);
    }
  };
  date(to);
  fs.utimesSync(to, MTIME, MTIME);
  return to;
}

/** The server on the study vault, with a home of its own; resolves once `server.json` names its port. */
async function startServer(work, home) {
  const study = copyVault(VAULTS.study, work, VAULT_IDS.study);
  const engineering = copyVault(VAULTS.engineering, work, VAULT_IDS.engineering);
  const env = { ...process.env, ANYDAG_HOME: home, ANYDAG_CLOUD: "off" };
  delete env.ANYDAG_TOKEN;
  const child = spawn(
    process.execPath,
    [path.join(root, "server/dist/anydag-server.mjs"), study, "--page", path.join(root, "dist")],
    {
      env,
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  const runtime = path.join(home, "server.json");
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error(`the server stopped (${child.exitCode})`);
    try {
      const { port } = JSON.parse(fs.readFileSync(runtime, "utf8"));
      const origin = `http://127.0.0.1:${port}`;
      /* Any answer: without the token `anydag serve` says 401, which is still a server that is up. */
      if (await fetch(`${origin}/api/health`).catch(() => null)) return { child, origin, study, engineering };
    } catch {
      /* Not written yet. */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error("the server never answered");
}

/**
 * What the home held when the server started, per vault — the tabs and the settings a window keeps —
 * and how to put it back before a picture drawn with the window.
 */
async function homeState(api, origin, ids) {
  const read = async (route, vault) => (await (await api(`${origin}${route}${vault ? `?vault=${vault}` : ""}`)).json()) ?? {};
  const app = (await read("/api/settings")).settings ?? {};
  const vaults = {};
  for (const id of Object.values(ids)) vaults[id] = (await read("/api/vault/settings", id)).settings ?? {};
  const put = (route, vault, body) =>
    api(`${origin}${route}${vault ? `?vault=${vault}` : ""}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return async () => {
    await put("/api/settings", null, { settings: app });
    for (const [id, settings] of Object.entries(vaults)) {
      await put("/api/vault/settings", id, { settings });
      await put("/api/tabs", id, { tabs: null });
    }
  };
}

/** A browser context as every picture has it: its size, its theme's scheme, the clock, the token. */
async function contextFor(browser, origin, token, { size, scale = SCALE, motion = "reduce", dark = false }) {
  const context = await browser.newContext({
    viewport: { width: size[0], height: size[1] },
    deviceScaleFactor: scale,
    locale: "en-GB",
    timezoneId: "UTC",
    reducedMotion: motion,
    colorScheme: dark ? "dark" : "light",
  });
  await context.clock.setFixedTime(new Date(CLOCK));
  await enter(context, origin, token);
  return context;
}

/** One PNG as WebP, encoded by the browser's own libwebp: no image tool to install, the same bytes each run. */
async function webp(encoder, png) {
  const b64 = await encoder.evaluate(
    async ([data, quality]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const blob = await canvas.convertToBlob({ type: "image/webp", quality });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    },
    [png.toString("base64"), QUALITY],
  );
  return Buffer.from(b64, "base64");
}

/** A board item at 1:1, its box and a margin as the viewport: the diagram at its real size. */
async function itemSize(browser, origin, token, pic, url) {
  const context = await contextFor(browser, origin, token, { size: [1600, 1200], scale: 1 });
  const page = await context.newPage();
  await page.goto(url);
  await board(page);
  const box = await page.evaluate((id) => {
    const el = document.querySelector(`[data-dag-item="${id}"]`);
    return el ? { w: el.offsetWidth, h: el.offsetHeight } : null;
  }, pic.item);
  await context.close();
  if (!box) throw new Error(`no item \`${pic.item}\` on the board`);
  const pad = 32;
  return { desktop: [box.w + pad * 2, box.h + pad * 2], phone: [358, box.h + pad * 2] };
}

/** Park the board's layer at 1:1 with the item at the margin, as `snapshot.mjs --item` does. */
async function placeItem(page, id, pad = 32) {
  await page.evaluate(
    ([item, pad]) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector(`[data-dag-item="${item}"]`)).transform);
      const layer = document.querySelector(".dag-layer");
      layer.style.transformOrigin = "0 0";
      layer.style.transform = `translate(${pad - m.e}px, ${pad - m.f}px)`;
    },
    [id, pad],
  );
  await page.waitForTimeout(200);
}

/** A style on every document the page opens, from its first paint. */
function addStyle(page, css) {
  return page.addInitScript((text) => {
    addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = text;
      document.head.append(s);
    });
  }, css);
}

async function capture(browser, encoder, env, pic, theme, crop, size) {
  const { origin, token, ids, reset } = env;
  if (pic.window) await reset();
  const context = await contextFor(browser, origin, token, { size, dark: theme === "paper-dark" });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  await addStyle(page, QUIET + (pic.style ?? ""));
  const url = `${pic.url(crop)}&${new URLSearchParams({ vault: ids[pic.vault], ...(theme ? { theme } : {}) })}`;
  await page.goto(`${origin}${url}`);
  await pic.ready(page);
  await page.evaluate(() => document.fonts.ready);
  await pic.prepare?.(page, crop);
  if (pic.item) await placeItem(page, pic.item);
  /* A region below the window's bars: the viewport grows by what is above it, so the region is the size. */
  let clip;
  if (pic.region) {
    const r = await page.locator(pic.region).first().boundingBox();
    await page.setViewportSize({ width: size[0], height: Math.ceil(r.y) + size[1] });
    await page.waitForTimeout(300);
    const at = await page.locator(pic.region).first().boundingBox();
    clip = { x: 0, y: Math.round(at.y), width: size[0], height: size[1] };
  }
  await page.waitForTimeout(400);
  const png = await page.screenshot({ clip, animations: "disabled" });
  await context.close();
  if (problems.length) throw new Error(`${pic.name}: ${problems.join("; ")}`);
  return webp(encoder, png);
}

/**
 * The Graph coming to rest, recorded: the page opened with no reduced motion and the recording
 * started before it, so it runs from the first spiral to the frame the scene stops on. Muted, since
 * a screencast has no sound; VP8 in WebM, which every browser the page meets plays.
 */
async function record(browser, env, file) {
  const pic = PICTURES.find((p) => p.name === "graph");
  const size = pic.size.desktop;
  const context = await contextFor(browser, env.origin, env.token, { size, scale: 1, motion: "no-preference" });
  const page = await context.newPage();
  await addStyle(page, `html,body{background:#${FIELD.field}!important}${QUIET}${ON_FIELD}`);
  /* The data and the chunks are fetched once before the recording, so it opens on the graph, not on a load. */
  const url = `${env.origin}${pic.url()}&vault=${env.ids.study}`;
  await page.goto(url);
  await pic.ready(page);
  await page.goto("about:blank");
  await page.setContent(`<body style="margin:0;background:#${FIELD.field}"></body>`);
  const tmp = `${file}.part`;
  await page.screencast.start({ path: tmp, size: { width: size[0], height: size[1] } });
  await page.goto(url);
  await page.locator('[data-dag-graph="rest"]').waitFor({ timeout: RECORD_MS });
  await page.waitForTimeout(600);
  await page.screencast.stop();
  await context.close();
  fs.renameSync(tmp, file);
}

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

/** Opens the engineering vault beside the study one, and answers both ids and how to reset the home. */
async function vaultsOf(server) {
  const { cookie: token } = await signIn(server.origin);
  const api = authed(token);
  const open = await api(`${server.origin}/api/vaults/open`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: server.engineering }),
  });
  if (!open.ok) throw new Error(`could not open the engineering vault (${open.status})`);
  const { vaults } = await (await api(`${server.origin}/api/vaults`)).json();
  const idOf = (folder) => vaults.find((v) => path.resolve(v.path) === path.resolve(folder))?.id;
  const ids = { study: idOf(server.study), engineering: idOf(server.engineering) };
  return { origin: server.origin, token, ids, reset: await homeState(api, server.origin, ids) };
}

/** One file written, or its failure said; answers whether it was written. */
async function write(file, size, draw, written) {
  try {
    await draw(file);
    written.push({ file, size });
    return true;
  } catch (e) {
    console.error(`site:pictures: ${path.basename(file)} failed — ${e.message ?? e}`);
    return false;
  }
}

/** Every picture asked for, each theme and crop; answers how many failed. */
async function drawAll(browser, env, written) {
  const encoder = await (await browser.newContext()).newPage();
  let failed = 0;
  /* The pictures drawn with the window first: a page opened later may leave a tab behind. */
  const order = [...PICTURES.filter((p) => p.window), ...PICTURES.filter((p) => !p.window)];
  for (const pic of order.filter((p) => !only || only.includes(p.name))) {
    const sizes = pic.item
      ? await itemSize(browser, env.origin, env.token, pic, `${env.origin}${pic.url()}&vault=${env.ids[pic.vault]}`)
      : pic.size;
    for (const theme of pic.theme === false ? [null] : THEMES) {
      for (const crop of ["desktop", "phone"]) {
        const file = path.join(out, `${[pic.name, theme, crop].filter(Boolean).join("-")}.webp`);
        const draw = async (f) => fs.writeFileSync(f, await capture(browser, encoder, env, pic, theme, crop, sizes[crop]));
        if (!(await write(file, sizes[crop], draw, written))) failed++;
      }
    }
  }
  if (!only || only.includes("graph-settling")) {
    const size = PICTURES.find((p) => p.name === "graph").size.desktop;
    if (!(await write(path.join(out, "graph-settling.webm"), size, (f) => record(browser, env, f), written))) failed++;
  }
  return failed;
}

async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-pictures-"));
  const home = path.join(work, "home");
  fs.mkdirSync(home);
  const written = [];
  let failed = 0;
  let browser;
  let server;
  try {
    if (!args.includes("--no-build")) build();
    server = await startServer(work, home);
    process.env.ANYDAG_HOME = home;
    const env = await vaultsOf(server);
    const { chromium } = createRequire(import.meta.url)("@playwright/test");
    browser = await launch(chromium);
    fs.mkdirSync(out, { recursive: true });
    failed = await drawAll(browser, env, written);
  } finally {
    await browser?.close();
    server?.child.kill();
    /* Only the folder this run made, named in full. */
    if (path.basename(work).startsWith("anydag-pictures-") && path.dirname(work) === os.tmpdir())
      fs.rmSync(work, { recursive: true, force: true });
  }

  let total = 0;
  for (const { file, size } of written) {
    const n = fs.statSync(file).size;
    total += n;
    console.log(`${path.relative(root, file).padEnd(52)} ${`${size[0]}×${size[1]}`.padStart(10)}  ${kb(n).padStart(10)}`);
  }
  console.log(`${written.length} files, ${kb(total)}${failed ? `, ${failed} failed` : ""}`);
  if (failed) process.exit(1);
}

await main();
