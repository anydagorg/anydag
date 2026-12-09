/* AnyDag.com — what this page's script does: switch the theme, put the visitor's system first among
   the download buttons, and play the Graph coming to rest once. Without it the page is whole: the
   system's theme, three plain download links per group, and the Graph's still. No analytics, no
   cookies, and no request to another host. */

(() => {
  const root = document.documentElement;
  const toggle = document.querySelector(".theme");

  /* ------------------------------------------------------------- the theme */

  function store(theme) {
    try {
      localStorage.setItem("anydag-site-theme", theme);
    } catch {
      /* A browser that refuses storage still gets the theme for this visit. */
    }
  }

  function paint(theme) {
    root.dataset.theme = theme;
    if (!toggle) return;
    const next = theme === "dark" ? "light" : "dark";
    toggle.setAttribute("aria-label", `Switch to ${next} theme`);
    toggle.title = `Switch to ${next} theme`;
  }

  paint(root.dataset.theme === "dark" ? "dark" : "light");

  /* The switch is hidden in the page as written, since it does nothing without this script. */
  if (toggle) {
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      const theme = root.dataset.theme === "dark" ? "light" : "dark";
      paint(theme);
      store(theme);
    });
  }

  /* Follow the system while the visitor has not made a choice of their own. */
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
    let chosen = null;
    try {
      chosen = localStorage.getItem("anydag-site-theme");
    } catch {
      /* Same as above. */
    }
    if (chosen !== "light" && chosen !== "dark") paint(event.matches ? "dark" : "light");
  });

  /* ---------------------------------------------------------- the downloads */

  /* The page ships a plain link to each file in each group; this puts the visitor's system first,
     spelt out, and makes the others quiet. A phone, which the app does not run on, is offered the
     download section instead. `anydagSystem` is detect.js. Linux only for now (#1021): a group holds
     the Linux link alone, and a system with no link of its own leaves it as it is. */
  const narrow = matchMedia("(max-width: 480px)");

  const visitor = () =>
    globalThis.anydagSystem({
      userAgent: navigator.userAgent,
      platform: navigator.userAgentData?.platform || navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
      mobile: navigator.userAgentData?.mobile,
      narrow: narrow.matches,
    });

  function paintGroup(group, system) {
    const links = ["linux", "windows", "mac"]
      .map((name) => group.querySelector(`[data-system="${name}"]`))
      .filter((link) => link !== null);
    const first = links.find((link) => link.dataset.system === system);
    /* The download section has no phone button: it is where that button goes. */
    const phone = group.querySelector(".downloads__phone");
    const onPhone = system === "phone" && phone !== null;
    if (phone) phone.hidden = !onPhone;
    /* Moved, not reordered by CSS, so Tab walks them in the order they are seen. */
    group.append(...(first ? [first, ...links.filter((link) => link !== first)] : links));
    for (const link of links) {
      const quiet = onPhone || (first !== undefined && link !== first);
      link.classList.toggle("button--quiet", quiet);
      link.classList.toggle("button--primary", !quiet);
    }
  }

  function paintDownloads() {
    const system = visitor();
    for (const group of document.querySelectorAll(".downloads")) paintGroup(group, system);
  }

  paintDownloads();
  narrow.addEventListener("change", paintDownloads);

  /* macOS has a file per chip. Only Chromium will say which chip it is on; Safari and Firefox call
     every Mac "Intel", so with no answer the link stays on Apple Silicon. While no macOS link is on
     the page (#1021) this finds nothing to change. */
  navigator.userAgentData
    ?.getHighEntropyValues?.(["architecture"])
    .then(({ platform, architecture }) => {
      if (platform !== "macOS" || architecture !== "x86") return;
      for (const link of document.querySelectorAll('.downloads [data-system="mac"]')) {
        link.href = link.href.replace("-arm64.dmg", "-x64.dmg");
      }
    })
    .catch(() => {
      /* A browser that refuses the question gets Apple Silicon. */
    });

  /* -------------------------------------------------------------- the Graph */

  /* When the Graph comes into view it plays a few seconds of itself coming to rest, once, and then
     the still takes its place for good (L5.2). Not with reduced motion, not on the phone crop (the
     recording is the desktop crop), and never in a loop. Any failure leaves the still. */
  const graph = document.querySelector("[data-graph]");
  const still = matchMedia("(prefers-reduced-motion: reduce), (max-width: 759px)");
  if (!graph || still.matches || !("IntersectionObserver" in globalThis)) return;

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "none";
  video.setAttribute("aria-hidden", "true");
  video.setAttribute("tabindex", "-1");

  let done = false;
  const rest = () => {
    if (done) return;
    done = true;
    graph.classList.remove("graph--waiting");
    video.remove();
  };

  graph.classList.add("graph--waiting");
  video.addEventListener("ended", rest);
  video.addEventListener("error", rest);
  still.addEventListener("change", () => {
    if (still.matches) rest();
  });

  const watch = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      video.src = "assets/pictures/graph-settling.webm";
      graph.append(video);
      video.play().catch(rest);
    },
    { threshold: 0.4 },
  );
  watch.observe(graph);
})();
