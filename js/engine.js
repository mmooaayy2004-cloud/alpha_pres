/* =====================================================================
   engine.js — slide navigation, 3D phones, scene choreography, HUD.
   Keys: → / Space / PageDown = next · ← / PageUp = previous · Home/End
         F = fullscreen · M = music · B = lighter 3D background · H = help
   URL options: #5 opens slide 5 · ?static&slide=5 renders a still frame
   ===================================================================== */
(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  const STATIC = params.has("static");
  if (STATIC) document.body.classList.add("static");

  const stage = document.getElementById("stage");
  const slides = Array.from(document.querySelectorAll(".slide"));
  const N = slides.length;
  const $ = (id) => document.getElementById(id);
  let cur = -1, lastNav = 0;
  const timers = new Map();

  // ------------------------------------------------------------------ fit 1920x1080 into the window
  function fit() {
    const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = "translate(" + (-960 * s) + "px," + (-540 * s) + "px) scale(" + s + ")";
  }
  window.addEventListener("resize", fit); fit();

  // ------------------------------------------------------------------ build 3D phones
  document.querySelectorAll(".phone").forEach(function (ph) {
    const screens = (ph.dataset.screens || "").split(",").filter(Boolean);
    let slices = "";
    for (let z = 1; z <= 14; z++) slices += '<div class="ph-slice" style="--z:-' + z + 'px"></div>';
    let imgs = screens.map(function (s, i) {
      return '<img src="assets/screens/' + s + '.jpg" alt="" class="' + (i === 0 ? "on" : "") + '" loading="eager" decoding="async">';
    }).join("");
    let tag = "";
    if (ph.dataset.tag) { const t = ph.dataset.tag.split("|"); tag = '<div class="ph-tag">' + t[0] + (t[1] ? "<small>" + t[1] + "</small>" : "") + "</div>"; }
    ph.innerHTML = '<div class="ph-float"><div class="ph-body">' + slices +
      '<div class="ph-back"></div><div class="ph-front"><div class="ph-screen">' + imgs + '</div></div>' +
      '<div class="ph-glare"></div><div class="ph-rim"></div></div><div class="ph-shadow"></div></div>' + tag;
    // rv transitions live on the outer element; keep its own 3D context
  });

  // ------------------------------------------------------------------ per-slide life cycle
  function startSlide(sl) {
    // phones that cycle through several real screens (+ linked step lists)
    sl.querySelectorAll(".phone[data-screens]").forEach(function (ph) {
      const imgs = ph.querySelectorAll(".ph-screen img");
      const steps = ph.dataset.steps ? document.querySelectorAll(ph.dataset.steps + " .step") : [];
      let i = 0;
      const show = function (k) {
        imgs.forEach((im, j) => im.classList.toggle("on", j === k));
        steps.forEach((st, j) => { st.classList.toggle("cur", j === k); st.classList.toggle("done", j < k); });
      };
      show(0);
      if (imgs.length > 1 && !STATIC) {
        const int = +(ph.dataset.int || 3000);
        const id = setInterval(function () { i = (i + 1) % imgs.length; show(i); }, int);
        addTimer(sl, id);
        // clicking a step jumps the phone to that screen
        steps.forEach((st, j) => st.onclick = function () { i = j; show(j); });
      }
    });
    // number count-ups
    sl.querySelectorAll(".count").forEach(function (el) {
      const to = +el.dataset.to; if (STATIC) { el.textContent = to; return; }
      const d0 = parseFloat(getComputedStyle(el.closest(".rv") || el).getPropertyValue("--d")) || 0;
      const dur = 1600, t0 = performance.now() + d0 * 1000 + 200;
      el.textContent = "0";
      const tick = function (now) {
        const k = Math.min(1, Math.max(0, (now - t0) / dur));
        const e = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(to * e);
        if (k < 1 && sl.classList.contains("active")) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // progress rings
    sl.querySelectorAll(".meter .val").forEach(function (c) { c.style.strokeDashoffset = (597 * (1 - +c.dataset.p)).toFixed(1); });
  }
  function stopSlide(sl) {
    (timers.get(sl) || []).forEach(clearInterval); timers.set(sl, []);
    setTimeout(function () {
      if (sl.classList.contains("active")) return;
      sl.querySelectorAll(".meter .val").forEach(c => c.style.strokeDashoffset = "597");
    }, 1300);
  }
  function addTimer(sl, id) { if (!timers.has(sl)) timers.set(sl, []); timers.get(sl).push(id); }

  // ------------------------------------------------------------------ navigation
  function go(n, opts) {
    opts = opts || {};
    n = Math.max(0, Math.min(N - 1, n));
    if (n === cur) return;
    const dir = n > cur ? 1 : -1;
    const prev = slides[cur];
    if (prev) {
      prev.classList.remove("active");
      prev.classList.toggle("back", dir < 0);
      if (!STATIC && !opts.instant) {
        prev.classList.add("leaving");
        setTimeout(() => prev.classList.remove("leaving"), 1150);
      }
      stopSlide(prev);
    }
    const sl = slides[n];
    sl.classList.toggle("back", dir < 0);
    sl.classList.remove("leaving");
    if (opts.instant || STATIC) {
      sl.style.transition = "none"; sl.querySelectorAll(".rv,.bar3d,.flow.draw,.wedge,.meter .val").forEach(e => e.style.transition = "none");
    }
    // force style flush so entering transitions start from the "away" pose
    void sl.offsetWidth;
    sl.classList.add("active");
    if (opts.instant || STATIC) {
      void sl.offsetWidth;
      requestAnimationFrame(() => { sl.style.transition = ""; sl.querySelectorAll(".rv,.bar3d,.flow.draw,.wedge,.meter .val").forEach(e => e.style.transition = ""); });
    }
    cur = n;
    startSlide(sl);

    // 3D camera + depth of field
    const bg = sl.dataset.bg || "hero";
    if (window.BG && BG.ok) {
      if (opts.instant || STATIC) BG.snap(bg); else { BG.set(bg); BG.kick(dir); }
    }
    stage.classList.toggle("soft", sl.dataset.soft === "1");
    stage.classList.toggle("softer", sl.dataset.soft === "2");
    stage.classList.toggle("cover", n === 0);
    if (window.AUDIO && !opts.instant) AUDIO.whoosh();

    // HUD
    $("cur").textContent = String(n + 1).padStart(2, "0");
    $("tot").textContent = String(N).padStart(2, "0");
    $("secname").textContent = sl.dataset.sec || "";
    $("progress").firstElementChild.style.width = ((n + 1) / N * 100) + "%";
    if (!STATIC) history.replaceState(null, "", "#" + (n + 1));
  }
  const next = () => go(cur + 1), prev = () => go(cur - 1);
  function nav(fn) { const t = performance.now(); if (t - lastNav < 280) return; lastNav = t; fn(); }

  // ------------------------------------------------------------------ input
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if ($("help").classList.contains("show") && (k === "Escape" || k === "h" || k === "H" || k === "?")) { $("help").classList.remove("show"); return; }
    if ($("lightbox").classList.contains("show") && k === "Escape") { $("lightbox").classList.remove("show"); return; }
    if (k === "ArrowRight" || k === " " || k === "PageDown" || k === "Enter") { e.preventDefault(); skipIntro(); nav(next); }
    else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") { e.preventDefault(); nav(prev); }
    else if (k === "Home") go(0);
    else if (k === "End") go(N - 1);
    else if (k === "f" || k === "F") toggleFull();
    else if (k === "m" || k === "M") toggleMusic();
    else if (k === "b" || k === "B") toggleLite();
    else if (k === "h" || k === "H" || k === "?") $("help").classList.toggle("show");
  });
  $("bNext").onclick = () => { skipIntro(); nav(next); };
  $("bPrev").onclick = () => nav(prev);
  $("bFull").onclick = toggleFull;
  $("bMusic").onclick = toggleMusic;
  $("bHelp").onclick = () => $("help").classList.toggle("show");
  $("help").onclick = (e) => { if (e.target.id === "help") $("help").classList.remove("show"); };

  function toggleFull() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen && document.exitFullscreen();
  }
  document.addEventListener("fullscreenchange", () => $("bFull").classList.toggle("on", !!document.fullscreenElement));
  function toggleMusic() {
    if (!window.AUDIO) return;
    const on = AUDIO.toggle();
    $("bMusic").classList.toggle("on", on);
    $("bMusic").innerHTML = ICON(on ? "music" : "music");
    $("bMusic").title = on ? "كتم الموسيقى (M)" : "موسيقى خلفية هادئة (M)";
  }
  let lite = false;
  function toggleLite() {
    lite = !lite;
    if (window.BG && BG.ok) BG.setScale(lite ? 0.34 : 0.6);
  }

  // diagrams: click to enlarge
  document.querySelectorAll(".zoomable").forEach(function (z) {
    z.addEventListener("click", function () {
      $("lightbox").querySelector("img").src = z.querySelector("img").src;
      $("lightbox").classList.add("show");
    });
  });
  $("lightbox").onclick = () => $("lightbox").classList.remove("show");

  // touch swipe (tablet / touchscreen)
  let tx = null;
  stage.addEventListener("touchstart", e => { tx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener("touchend", e => {
    if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 60) nav(dx < 0 ? next : prev);
  });

  // pointer parallax + idle cursor hiding
  let idleT = null;
  document.addEventListener("mousemove", function (e) {
    const px = (e.clientX / window.innerWidth - 0.5) * 2, py = (e.clientY / window.innerHeight - 0.5) * 2;
    stage.style.setProperty("--px", px.toFixed(3)); stage.style.setProperty("--py", py.toFixed(3));
    document.body.classList.remove("idle");
    clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add("idle"), 2600);
  });

  // ------------------------------------------------------------------ intro (first load only)
  const intro = $("intro");
  let introDone = false;
  function skipIntro() { if (introDone) return; introDone = true; intro.classList.add("done"); setTimeout(() => intro.remove(), 1300); }

  // ------------------------------------------------------------------ start
  let start = 0;
  const hashN = parseInt((location.hash || "").replace("#", ""), 10);
  if (params.has("slide")) start = (parseInt(params.get("slide"), 10) || 1) - 1;
  else if (hashN) start = hashN - 1;

  if (STATIC || start > 0) {
    skipIntro(); intro.remove(); introDone = true;
    go(start, { instant: true });
  } else {
    if (window.BG && BG.ok) BG.snap("hero");
    setTimeout(function () { skipIntro(); go(0); }, 2300);
  }
  if (STATIC) { stage.querySelector(".grain").remove(); }

  window.DECK = { go: (n) => go(n - 1, { instant: true }), next, prev, get index() { return cur + 1; }, count: N };
})();
