/* AnyDag.com — what this page's script does: switch the theme, put the visitor's system first among
   the download buttons, and open a screenshot over the page. No analytics, no cookies, no
   third-party requests. */

(() => {
  const root = document.documentElement;
  const toggle = document.querySelector(".theme");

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

  toggle?.addEventListener("click", () => {
    const theme = root.dataset.theme === "dark" ? "light" : "dark";
    paint(theme);
    store(theme);
  });

  /* Follow the system while the visitor has not made a choice of their own. */
  const system = matchMedia("(prefers-color-scheme: dark)");
  system.addEventListener("change", (event) => {
    let chosen = null;
    try {
      chosen = localStorage.getItem("anydag-site-theme");
    } catch {
      /* Same as above. */
    }
    if (chosen !== "light" && chosen !== "dark") paint(event.matches ? "dark" : "light");
  });

  /* The downloads. The page ships three plain links to the files; this puts the visitor's system
     first, spelt out, and makes the other two smaller. A phone, which the app does not run on, is
     offered the downloads section. `anydagSystem` is detect.js. */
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
    const links = ["linux", "windows", "mac"].map((name) => group.querySelector(`[data-system="${name}"]`));
    const first = links.find((link) => link.dataset.system === system);
    /* The downloads section has no phone button: it is where that button goes. */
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
    for (const card of document.querySelectorAll(".platform")) {
      const here = card.dataset.platform === system;
      card.classList.toggle("is-detected", here);
      card.querySelector(".platform__tag").hidden = !here;
    }
  }

  paintDownloads();
  narrow.addEventListener("change", paintDownloads);

  /* macOS has a file per chip. Only Chromium will say which chip it is on; Safari and Firefox call
     every Mac "Intel", so with no answer the link stays on Apple Silicon. */
  navigator.userAgentData
    ?.getHighEntropyValues?.(["architecture"])
    .then(({ platform, architecture }) => {
      if (platform !== "macOS" || architecture !== "x86") return;
      for (const link of document.querySelectorAll('.downloads [data-system="mac"]')) {
        link.href = link.href.replace("-arm64.dmg", "-x64.dmg");
      }
      for (const chip of document.querySelectorAll("[data-chip]")) chip.textContent = "The macOS download is for Intel Macs.";
    })
    .catch(() => {
      /* A browser that refuses the question gets Apple Silicon. */
    });

  /* A screenshot opens in a dialog over the page instead of navigating away. The link is still a
     link: with JavaScript off it opens the image itself, as it did before. */
  const lightbox = document.getElementById("lightbox");
  if (lightbox && typeof lightbox.showModal === "function") {
    const image = lightbox.querySelector(".lightbox__image");
    const caption = lightbox.querySelector(".lightbox__caption");
    const close = lightbox.querySelector("[data-lightbox-close]");
    let opener = null;

    const open = (link) => {
      const thumb = link.querySelector("img");
      if (!thumb) return;
      const figure = link.closest("figure");
      const text = figure?.querySelector("figcaption");
      opener = link;
      image.src = link.href;
      image.alt = thumb.alt || "";
      caption.innerHTML = text ? text.innerHTML : image.alt;
      lightbox.showModal();
      document.documentElement.classList.add("lightbox-open");
    };

    for (const link of document.querySelectorAll(".shot__link")) {
      link.addEventListener("click", (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        open(link);
      });
    }

    close?.addEventListener("click", () => lightbox.close());

    /* The dialog has one control. Keep Tab on it rather than letting focus fall to the page behind. */
    lightbox.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusable = [
        ...lightbox.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"),
      ];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) lightbox.close();
    });

    lightbox.addEventListener("close", () => {
      document.documentElement.classList.remove("lightbox-open");
      image.removeAttribute("src");
      opener?.focus();
    });
  }
})();
