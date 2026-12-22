/* SHOPPA full screen charts (v1, 2026-12-21). ONE shared file for every HTML page.
 *
 * Adds a full screen button to every chart on the page:
 *   - Plotly charts: an extra button at the end of the chart's own toolbar (the modebar).
 *     If a chart has no toolbar, a small corner button instead.
 *   - Chart.js charts and big SVG line charts: a small corner button (top right).
 * Esc, the X button, or a click on the dark area outside the chart closes full screen.
 *
 * Nothing about pan, zoom, legends or hover changes: the button is separate, so a click on
 * the chart itself still does what it did before.
 * Same approach as the VIX tracker's earlier click-to-zoom: the chart's own box is pinned to
 * the screen (or, if the page layout would hide it, lifted into the full screen layer), the
 * chart library resizes it, and on close it goes back with its original shape. Data is never
 * redrawn.
 *
 * Opt out on any element: data-nofs. Opt an SVG in: data-fs.
 */
(function () {
  "use strict";
  if (window.__shoppaFS) return;
  window.__shoppaFS = true;

  var ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
    '<path d="M3 9V3h6v2H5v4H3zm12-6h6v6h-2V5h-4V3zM3 15h2v4h4v2H3v-6zm16 0h2v6h-6v-2h4v-4z" fill="currentColor"/></svg>';
  var MB_ICON = '<svg viewBox="0 0 1000 1000" class="icon" height="1em" width="1em" aria-hidden="true">' +
    '<path d="M125 375V125h250v83H208v167h-83zm500-250h250v250h-83V208H625v-83zM125 625h83v167h167v83H125V625zm667 0h83v250H625v-83h167V625z"></path></svg>';

  var css = [
    ".sfs-btn{position:absolute;top:6px;right:6px;z-index:6;width:28px;height:28px;padding:0;border-radius:6px;",
    "border:1px solid rgba(150,160,180,.45);background:rgba(20,24,32,.72);color:#e6ebf5;cursor:pointer;",
    "display:flex;align-items:center;justify-content:center;opacity:.6;transition:opacity .15s}",
    ".sfs-btn:hover,.sfs-btn:focus-visible{opacity:1;outline:none;border-color:#8fb3ff}",
    "@media (hover:none){.sfs-btn{opacity:.85}}",
    ".sfs-wrap{position:relative;display:block}",
    "html.sfs-open,html.sfs-open body{overflow:hidden!important}",
    ".sfs-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(12,14,18,.96)}",
    ".sfs-bar{position:absolute;top:10px;left:14px;right:14px;height:44px;display:flex;justify-content:space-between;align-items:center;gap:12px;font-family:system-ui,'Segoe UI',sans-serif}",
    ".sfs-title{color:#e0e4ec;font-size:13px;font-weight:700;letter-spacing:.04em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}",
    ".sfs-hint{color:#8a90a0;font-size:11px;margin-left:10px;font-weight:500}",
    ".sfs-close{flex:0 0 auto;width:44px;height:44px;border-radius:50%;border:1px solid #6a6a70;background:#2c2c2e;color:#fff;font-size:26px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}",
    ".sfs-close:hover,.sfs-close:focus-visible{background:#ff453a;border-color:#ff453a;outline:none}",
    ".sfs-full{position:fixed!important;top:62px!important;left:12px!important;right:12px!important;bottom:12px!important;",
    "width:auto!important;height:auto!important;max-width:none!important;max-height:none!important;margin:0!important;",
    "z-index:2147483001!important;transform:none!important}",
    "svg.sfs-full{width:calc(100vw - 24px)!important;height:calc(100vh - 74px)!important}",
    ".sfs-full .sfs-btn{display:none}",
    "@media (max-width:720px){.sfs-hint{display:none}}"
  ].join("");

  function addCss() {
    if (document.getElementById("sfs-css")) return;
    var s = document.createElement("style");
    s.id = "sfs-css";
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  var open = null;

  // ---------- helpers ----------
  function txt(el) { return el ? (el.textContent || "").replace(/\s+/g, " ").trim() : ""; }

  function titleFor(target, fallback) {
    if (fallback) return fallback;
    var el = target;
    for (var depth = 0; el && depth < 4; depth++, el = el.parentElement) {
      var p = el.previousElementSibling;
      for (var k = 0; p && k < 3; k++, p = p.previousElementSibling) {
        if (p.classList && (p.classList.contains("sfs-btn"))) continue;
        var t = txt(p);
        if (t && t.length <= 90 && !p.querySelector("canvas,svg.main-svg,.js-plotly-plot")) return t;
      }
    }
    return document.title || "Chart";
  }

  // An ancestor that creates a stacking context or containing block would trap a
  // position:fixed chart under the overlay. If one exists, lift the chart into the overlay.
  function trapped(el) {
    for (var a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      var cs = getComputedStyle(a);
      if ((cs.transform && cs.transform !== "none") || (cs.filter && cs.filter !== "none") ||
          (cs.perspective && cs.perspective !== "none") || /paint|layout|strict|content/.test(cs.contain || "") ||
          (cs.backdropFilter && cs.backdropFilter !== "none") || /transform|filter|perspective/.test(cs.willChange || "") ||
          (cs.position !== "static" && cs.zIndex !== "auto") || parseFloat(cs.opacity) < 1 ||
          cs.isolation === "isolate" || (cs.mixBlendMode && cs.mixBlendMode !== "normal")) return true;
    }
    return false;
  }

  function relHost(host) {
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
  }

  function cornerButton(host, onClick, label) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "sfs-btn";
    b.title = label || "Full screen";
    b.setAttribute("aria-label", label || "Open chart full screen");
    b.innerHTML = ICON;
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); onClick(); });
    ["mousedown", "pointerdown", "touchstart"].forEach(function (ev) {
      b.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
    });
    host.appendChild(b);
    return b;
  }

  // ---------- per-library resize ----------
  function chartjsOf(canvas) {
    var C = window.Chart;
    if (!C) return null;
    try {
      if (C.getChart) return C.getChart(canvas) || null;
      if (C.instances) {
        for (var k in C.instances) if (C.instances[k] && C.instances[k].canvas === canvas) return C.instances[k];
      }
    } catch (e) {}
    return null;
  }

  function kick() { try { window.dispatchEvent(new Event("resize")); } catch (e) {} }

  var KIND = {
    plotly: {
      enter: function (gd, st) {
        var P = window.Plotly;
        var L = gd.layout || {};
        st.saved = { h: L.height, w: L.width, a: L.autosize };
        if (!P) return kick();
        try { P.relayout(gd, { autosize: true, height: null, width: null }); } catch (e) { kick(); }
      },
      leave: function (gd, st) {
        var P = window.Plotly, s = st.saved || {};
        if (!P) return kick();
        function v(x) { return x === undefined ? null : x; }
        // no Plots.resize here: it would wipe the restored explicit height
        try { P.relayout(gd, { autosize: v(s.a), height: v(s.h), width: v(s.w) }); } catch (e) { kick(); }
      }
    },
    chartjs: {
      enter: function (box, st) {
        var ch = st.chart;
        st.keep = ch.options.maintainAspectRatio;
        st.shape = ch.aspectRatio;   // Chart.js overwrites its remembered shape while full screen
        ch.options.maintainAspectRatio = false;
        refit(ch);
      },
      leave: function (box, st) {
        var ch = st.chart;
        ch.options.maintainAspectRatio = st.keep;
        if (st.shape) ch.options.aspectRatio = st.shape;
        refit(ch);
      }
    },
    svg: { enter: function () {}, leave: function () {} },
    other: { enter: kick, leave: kick }
  };

  function refit(ch) {
    try { if (ch.stop) ch.stop(); ch.resize(); } catch (e) {}
    requestAnimationFrame(function () { try { ch.resize(); } catch (e) {} });
  }

  // ---------- open / close ----------
  function enter(target, kind, st) {
    if (open) return;
    st = st || {};
    var overlay = document.createElement("div");
    overlay.className = "sfs-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    var bar = document.createElement("div");
    bar.className = "sfs-bar";
    var title = document.createElement("div");
    title.className = "sfs-title";
    title.textContent = titleFor(target, st.title);
    var hint = document.createElement("span");
    hint.className = "sfs-hint";
    hint.textContent = "Esc or click outside to close";
    title.appendChild(hint);
    var btn = document.createElement("button");
    btn.className = "sfs-close";
    btn.type = "button";
    btn.setAttribute("aria-label", "Close full screen chart");
    btn.textContent = "\u00d7";
    btn.addEventListener("click", function (e) { e.stopPropagation(); close(); });
    bar.appendChild(title);
    bar.appendChild(btn);
    overlay.appendChild(bar);
    overlay.addEventListener("click", function (e) { if (e.target === overlay || e.target === bar) close(); });

    // spacer keeps the page the same height so nothing jumps while the chart is away
    var cs = getComputedStyle(target);
    var spacer = document.createElement("div");
    spacer.style.height = target.offsetHeight + "px";
    spacer.style.marginTop = cs.marginTop;
    spacer.style.marginBottom = cs.marginBottom;
    var lifted = trapped(target);
    target.parentNode.insertBefore(spacer, target);
    document.body.appendChild(overlay);
    if (lifted) overlay.appendChild(target);
    document.documentElement.classList.add("sfs-open");
    target.classList.add("sfs-full");
    open = { target: target, kind: kind, st: st, spacer: spacer, overlay: overlay, lifted: lifted };
    KIND[kind].enter(target, st);
    btn.focus({ preventScroll: true });
  }

  function close() {
    if (!open) return;
    var o = open;
    open = null;
    o.target.classList.remove("sfs-full");
    if (o.lifted) o.spacer.parentNode.insertBefore(o.target, o.spacer);
    o.spacer.remove();
    o.overlay.remove();
    document.documentElement.classList.remove("sfs-open");
    KIND[o.kind].leave(o.target, o.st);
  }

  document.addEventListener("keydown", function (e) {
    if (open && (e.key === "Escape" || e.key === "Esc")) { e.preventDefault(); close(); }
  }, true);

  // ---------- discovery ----------
  function plotlyTitle(gd) {
    var t = gd.layout && gd.layout.title;
    t = t && (t.text || (typeof t === "string" ? t : ""));
    return t ? String(t).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
  }

  function addModebarButton(gd) {
    var mb = gd.querySelector(".modebar");
    if (!mb) return false;
    if (mb.querySelector(".sfs-mb")) return true;
    var grp = document.createElement("div");
    grp.className = "modebar-group sfs-mb";
    var a = document.createElement("a");
    a.className = "modebar-btn";
    a.setAttribute("rel", "tooltip");
    a.setAttribute("data-title", "Full screen");
    a.setAttribute("aria-label", "Open chart full screen");
    a.setAttribute("role", "button");
    a.href = "#";
    a.innerHTML = MB_ICON;
    a.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      if (open && open.target === gd) close(); else enter(gd, "plotly", { title: plotlyTitle(gd) || null });
    });
    grp.appendChild(a);
    mb.appendChild(grp);
    return true;
  }

  function setupPlotly(gd) {
    if (gd.closest("[data-nofs]")) return;
    if (!gd.__sfs) {
      gd.__sfs = true;
      if (gd.on) {
        try { gd.on("plotly_afterplot", function () { fixPlotly(gd); }); } catch (e) {}
      }
    }
    fixPlotly(gd);
  }

  function fixPlotly(gd) {
    if (addModebarButton(gd)) {
      if (gd.__sfsCorner) { gd.__sfsCorner.remove(); gd.__sfsCorner = null; }
      return;
    }
    // no modebar (turned off on this chart): corner button instead
    if (!gd.__sfsCorner && gd.querySelector(".main-svg")) {
      relHost(gd);
      gd.__sfsCorner = cornerButton(gd, function () { enter(gd, "plotly", { title: plotlyTitle(gd) || null }); });
    }
  }

  function setupChartjs(canvas) {
    if (canvas.__sfs || canvas.closest("[data-nofs]")) return;
    var ch = chartjsOf(canvas);
    if (!ch) return;
    var box = canvas.parentElement;
    if (!box || box === document.body) return;
    canvas.__sfs = true;
    relHost(box);
    var t = ch.options && ch.options.plugins && ch.options.plugins.title && ch.options.plugins.title.display && ch.options.plugins.title.text;
    cornerButton(box, function () {
      enter(box, "chartjs", { chart: ch, title: t ? String(t) : null });
    });
  }

  function isChartSvg(svg) {
    if (svg.hasAttribute("data-fs")) return true;
    if (svg.closest(".js-plotly-plot,.apexcharts-canvas,button,a,[data-nofs]")) return false;
    if (svg.ownerSVGElement) return false;
    if (!svg.querySelector("polyline") && svg.querySelectorAll("rect").length < 8) return false;
    var r = svg.getBoundingClientRect();
    return r.width >= 260 && r.height >= 90;
  }

  function setupSvg(svg) {
    if (svg.__sfs) return;
    if (!isChartSvg(svg)) return;
    svg.__sfs = true;
    var wrap = svg.parentElement;
    if (!(wrap && wrap.classList.contains("sfs-wrap"))) {
      wrap = document.createElement("div");
      wrap.className = "sfs-wrap";
      svg.parentNode.insertBefore(wrap, svg);
      wrap.appendChild(svg);
    }
    cornerButton(wrap, function () { enter(svg, "svg", {}); });
  }

  function scan() {
    if (!document.body) return;
    var i, list;
    list = document.querySelectorAll(".js-plotly-plot");
    for (i = 0; i < list.length; i++) setupPlotly(list[i]);
    if (window.Chart) {
      list = document.querySelectorAll("canvas");
      for (i = 0; i < list.length; i++) setupChartjs(list[i]);
    }
    list = document.querySelectorAll("svg");
    for (i = 0; i < list.length; i++) setupSvg(list[i]);
  }

  var timer = null;
  function soon(ms) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; scan(); }, ms || 250);
  }

  function start() {
    addCss();
    scan();
    [600, 1500, 3500, 8000].forEach(function (ms) { setTimeout(scan, ms); });
    try {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          // ignore our own layer and Plotly's hover/modebar churn (afterplot handles Plotly)
          if (t && t.closest && (t.closest(".sfs-overlay") || t.closest(".svg-container"))) continue;
          soon(300);
          return;
        }
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    // tabs and buttons often draw charts on click: look again shortly after any click
    document.addEventListener("click", function () { if (!open) soon(400); }, true);
    window.addEventListener("load", function () { soon(100); });
  }

  window.ShoppaFullscreen = { scan: scan, close: close };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
