/* ============================================================
   Gallery layout engine + viewer
   No dependencies. Photos are grouped into justified rows so
   every image keeps its real aspect ratio (no cropping), and
   the whole composition is regenerated on each visit.
   ============================================================ */
(function () {
  "use strict";

  var wall = document.getElementById("wall");
  var dataEl = document.getElementById("photo-data");
  var spreadNo = document.getElementById("spreadNo");
  var footerSpread = document.getElementById("footerSpread");
  var page = document.querySelector(".page");

  /* AOS's own "disable" option leaves [data-aos] elements at opacity 0, so
     motion-sensitive visitors skip the library entirely and get a static wall. */
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasAOS = typeof window.AOS !== "undefined" && !reduceMotion;
  var photos = [];
  try {
    photos = JSON.parse(dataEl.textContent).map(function (p, i) {
      return {
        src: p.src,
        alt: p.alt || "",
        title: p.title || "Untitled",
        cat: p.cat || "Photograph",
        w: p.w || 1080,
        h: p.h || 1080,
        ar: (p.w || 1080) / (p.h || 1080),
        id: i
      };
    });
  } catch (err) {
    wall.innerHTML = "<p>Could not load the photographs.</p>";
    return;
  }

  if (hasAOS) {
    try {
      window.AOS.init({
        duration: 700,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
        once: true,
        offset: 60
      });
    } catch (e) {
      hasAOS = false;
    }
  }

  /* If the AOS script could not load (offline, blocked CDN), its stylesheet
     would leave [data-aos] elements at opacity 0. Drop the attributes so the
     photographs are simply visible. */
  if (!hasAOS) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-aos]"), function (el) {
      el.removeAttribute("data-aos");
      el.removeAttribute("data-aos-delay");
      el.removeAttribute("data-aos-duration");
    });
  }

  var plan = null;
  var visible = [];
  var layoutNo = 1;
  var photoCount = document.getElementById("photoCount");
  if (photoCount) photoCount.textContent = String(photos.length);

  var SEQUENCES = [
    [1, 2, 3, 2, 1],
    [1, 2, 2, 2, 2],
    [1, 3, 2, 3],
    [2, 2, 2, 3],
    [1, 1, 2, 2, 3],
    [1, 2, 3, 3],
    [2, 3, 2, 2],
    [1, 3, 1, 2, 2],
    [3, 2, 2, 2],
    [1, 2, 1, 2, 1, 2],
    [2, 3, 4],
    [1, 4, 2, 2]
  ];

  /* ---------- helpers ---------- */

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  /* Matches the --gutter clamp in CSS (14px..24px at 2vw). */
  function getGap() {
    return Math.min(24, Math.max(14, window.innerWidth * 0.02));
  }

  function sequenceFor(count) {
    if (count === 9) return pick(SEQUENCES);
    var seq = [];
    var left = count;
    while (left > 0) {
      var options = [1, 2, 3].filter(function (k) {
        return left - k === 0 || left - k >= 2;
      });
      if (!options.length) options = [left];
      var size = pick(options);
      seq.push(size);
      left -= size;
    }
    return seq;
  }

  /* Keep at least one landscape photo in a row so the rhythm
     doesn't turn into a wall of tall portraits. */
  function mixRow(order, start, size) {
    if (size < 2) return;
    var row = order.slice(start, start + size);
    var hasLandscape = row.some(function (p) {
      return p.ar > 1.05;
    });
    if (hasLandscape) return;
    for (var j = start + size; j < order.length; j++) {
      if (order[j].ar > 1.05) {
        var a = order[start + size - 1];
        order[start + size - 1] = order[j];
        order[j] = a;
        return;
      }
    }
  }

  /* ---------- plan ---------- */

  function makePlan(excludeNo) {
    var seq = sequenceFor(photos.length);
    var order = shuffle(photos);

    mixAllRows(order, seq);

    /* The opening image should carry the page: if the first row is a
       single portrait, trade it for a landscape when one is available. */
    if (seq[0] === 1 && order[0].ar <= 1.05) {
      for (var k = 1; k < order.length; k++) {
        if (order[k].ar > 1.05) {
          var tmp = order[0];
          order[0] = order[k];
          order[k] = tmp;
          mixAllRows(order, seq);
          break;
        }
      }
    }

    var cursor = 0;
    var rows = [];
    for (var i = 0; i < seq.length; i++) {
      var size = seq[i];
      rows.push({
        items: order.slice(cursor, cursor + size),
        align: pick(["start", "center", "end", "center"]),
        frac: Math.random(),
        drop: size === 2 && Math.random() < 0.38 ? (Math.random() < 0.5 ? 0 : 1) : -1,
        dropBy: rand(22, 46)
      });
      cursor += size;
    }

    var no = Math.floor(rand(1, 99));
    if (excludeNo && no === excludeNo) no = (no % 99) + 1;

    return {
      rows: rows,
      order: rows.flatMap(function (r) { return r.items; }),
      mobile: order.map(function () {
        return { frac: rand(0.78, 1), align: pick(["start", "center", "end"]) };
      }),
      no: no
    };
  }

  function mixAllRows(order, seq) {
    var cursor = 0;
    for (var i = 0; i < seq.length; i++) {
      mixRow(order, cursor, seq[i]);
      cursor += seq[i];
    }
  }

  /* ---------- wall rendering ---------- */

  function buildFigure(photo, index, width, height, options) {
    var fig = document.createElement("figure");
    fig.className = "frame";
    fig.style.width = width + "px";
    if (hasAOS) {
      fig.setAttribute("data-aos", "fade-up");
      fig.setAttribute("data-aos-delay", String((options && options.delay) || 0));
    }
    if (options && options.drop) fig.style.marginTop = options.drop + "px";
    if (width < 250) fig.classList.add("frame--tiny");

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "frame__open";
    btn.setAttribute("aria-label", "Open photograph " + (index + 1) + ": " + photo.title);

    var shell = document.createElement("span");
    shell.className = "frame__img";
    shell.style.height = height + "px";

    var img = document.createElement("img");
    img.src = photo.src;
    img.alt = photo.alt;
    img.width = photo.w;
    img.height = photo.h;
    img.loading = index < 3 ? "eager" : "lazy";
    img.decoding = "async";
    img.draggable = false;
    shell.appendChild(img);
    btn.appendChild(shell);

    var cap = document.createElement("figcaption");
    var num = document.createElement("span");
    num.className = "num";
    num.textContent = pad(index + 1);
    var title = document.createElement("span");
    title.className = "title";
    title.textContent = photo.title;
    var cat = document.createElement("span");
    cat.className = "cat";
    cat.textContent = photo.cat;
    cap.append(num, title, cat);

    fig.append(btn, cap);
    btn.addEventListener("click", function () {
      openViewer(index);
    });
    fig.addEventListener("click", function (e) {
      if (!e.target.closest("button")) openViewer(index);
    });

    return fig;
  }

  function renderWall() {
    if (!plan) return;

    /* Rebuilding empties the wall, which can clamp the scroll position to the
       top. Remember which photo was at the top of the viewport and put it back
       in the same place afterwards (matters for window resize / phone rotate). */
    var anchor = null;
    var seen = {};
    var before = wall.querySelectorAll(".frame");
    for (var b = 0; b < before.length; b++) {
      var br = before[b].getBoundingClientRect();
      if (br.bottom > 0 && !anchor) {
        anchor = { index: b, top: br.top };
      }
      /* Frames that already revealed themselves must not fade in again
         after the rebuild. */
      if (before[b].classList.contains("aos-animate")) seen[b] = true;
    }

    visible = [];
    wall.innerHTML = "";
    var W = wall.clientWidth;
    var gap = getGap();
    var mobile = W < 600;
    var index = 0;

    if (mobile) {
      wall.classList.add("wall--mobile");
      plan.order.forEach(function (photo, i) {
        var variant = plan.mobile[i];
        var width = Math.round(W * variant.frac);
        var height = Math.round(width / photo.ar);
        var fig = buildFigure(photo, index, width, Math.min(height, 1100), { delay: 0 });
        var row = document.createElement("div");
        row.className = "row";
        row.style.justifyContent =
          variant.align === "start" ? "flex-start" : variant.align === "end" ? "flex-end" : "center";
        row.appendChild(fig);
        wall.appendChild(row);
        visible.push(photo);
        index++;
      });
    } else {
      wall.classList.remove("wall--mobile");
      var maxRow = Math.min(Math.max(window.innerHeight * 0.68, 320), 640);
      var maxFeature = Math.min(Math.max(window.innerHeight * 0.78, 420), 780);
      var firstFeature = Math.min(Math.max(window.innerHeight * 0.58, 340), 600);

      /* Below 1000px a four-across strip makes the photos too small.
         Break it into two duos instead. */
      var workRows = plan.rows;
      if (W < 1000) {
        workRows = [];
        plan.rows.forEach(function (r) {
          if (r.items.length === 4) {
            workRows.push({ items: r.items.slice(0, 2), align: r.align, frac: r.frac, drop: r.drop, dropBy: r.dropBy });
            workRows.push({ items: r.items.slice(2), align: r.align === "start" ? "end" : "start", frac: 1 - r.frac, drop: -1, dropBy: r.dropBy });
          } else {
            workRows.push(r);
          }
        });
      }

      workRows.forEach(function (row) {
        var n = row.items.length;
        var el = document.createElement("div");
        el.className = "row";
        el.style.justifyContent =
          row.align === "start" ? "flex-start" : row.align === "end" ? "flex-end" : "center";
        var h;
        var widths = [];

        if (n === 1) {
          var featureCap = index === 0 ? firstFeature : maxFeature;
          var p = row.items[0];
          var frac;
          if (p.ar > 1.2) frac = 0.74 + row.frac * 0.26;
          else if (p.ar > 0.92) frac = 0.54 + row.frac * 0.16;
          else frac = 0.44 + row.frac * 0.16;
          var w = W * frac;
          h = w / p.ar;
          if (h > featureCap) {
            h = featureCap;
            w = h * p.ar;
          }
          widths.push(Math.round(w));
        } else {
          var sumAr = row.items.reduce(function (s, item) { return s + item.ar; }, 0);
          h = (W - gap * (n - 1) - 2) / sumAr;
          h = Math.min(Math.max(h, 160), maxRow);
          widths = row.items.map(function (item) { return Math.round(h * item.ar); });
        }

        var dropIndex = row.drop;
        row.items.forEach(function (photo, i) {
          var fig = buildFigure(photo, index, widths[i], Math.round(h), {
            drop: i === dropIndex ? row.dropBy : 0,
            delay: i * 70
          });
          el.appendChild(fig);
          visible.push(photo);
          index++;
        });
        wall.appendChild(el);
      });
    }

    spreadNo.textContent = pad(plan.no);
    footerSpread.textContent = pad(plan.no);
    buildThumbs();
    if (!viewer.hidden) renderViewer(current);
    if (hasAOS) {
      var rebuilt = wall.querySelectorAll(".frame");
      for (var r = 0; r < rebuilt.length; r++) {
        if (seen[r]) rebuilt[r].classList.add("aos-animate");
      }
    }
    if (anchor) {
      var restored = wall.querySelectorAll(".frame")[anchor.index];
      if (restored) {
        var delta = restored.getBoundingClientRect().top - anchor.top;
        if (Math.abs(delta) > 1) window.scrollBy(0, delta);
      }
    }

    if (hasAOS) {
      try {
        window.AOS.refreshHard();
      } catch (e) {
        /* AOS is optional; the wall still works without it. */
      }
    }
  }

  function newLayout(excludeNo) {
    plan = makePlan(excludeNo);
    layoutNo = plan.no;
    renderWall();
  }

  /* ---------- viewer ---------- */

  var viewer = document.getElementById("viewer");
  var vImg = document.getElementById("vImg");
  var vIndex = document.getElementById("vIndex");
  var vTotal = document.getElementById("vTotal");
  var vCat = document.getElementById("vCat");
  var vTitle = document.getElementById("vTitle");
  var vMeta = document.getElementById("vMeta");
  var vThumbs = document.getElementById("vThumbs");
  var vClose = document.getElementById("vClose");
  var vPrev = document.getElementById("vPrev");
  var vNext = document.getElementById("vNext");
  var vStage = document.getElementById("vStage");
  var current = 0;
  var lastFocus = null;
  var cache = {};

  function preload(photo) {
    if (!photo || cache[photo.src]) return;
    var im = new Image();
    im.src = photo.src;
    cache[photo.src] = im;
  }

  function buildThumbs() {
    vThumbs.innerHTML = "";
    visible.forEach(function (photo, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "viewer__thumb";
      btn.setAttribute("aria-label", "View " + photo.title);
      var img = document.createElement("img");
      img.src = photo.src;
      img.alt = "";
      img.loading = "lazy";
      btn.appendChild(img);
      btn.addEventListener("click", function () {
        renderViewer(i);
      });
      vThumbs.appendChild(btn);
    });
  }

  function markThumbs() {
    var thumbs = vThumbs.children;
    for (var i = 0; i < thumbs.length; i++) {
      thumbs[i].setAttribute("aria-current", i === current ? "true" : "false");
    }
  }

  function renderViewer(i) {
    if (!visible.length) return;
    current = (i + visible.length) % visible.length;
    var photo = visible[current];

    vImg.classList.remove("is-ready");
    vImg.src = photo.src;
    vImg.alt = photo.alt;
    if (vImg.complete) vImg.classList.add("is-ready");
    vImg.onload = function () {
      vImg.classList.add("is-ready");
    };

    vIndex.textContent = pad(current + 1);
    vTotal.textContent = pad(visible.length);
    vCat.textContent = photo.cat;
    vTitle.textContent = photo.title;
    vMeta.textContent = "Frame " + pad(current + 1) + " of " + pad(visible.length) + " · Layout " + pad(layoutNo);
    markThumbs();

    preload(visible[(current + 1) % visible.length]);
    preload(visible[(current - 1 + visible.length) % visible.length]);
  }

  function openViewer(i) {
    if (!visible.length) return;
    lastFocus = document.activeElement;
    current = i;
    renderViewer(i);
    viewer.hidden = false;
    document.body.classList.add("viewer-open");
    if (page) page.inert = true;
    vClose.focus({ preventScroll: true });
  }

  function closeViewer() {
    viewer.hidden = true;
    document.body.classList.remove("viewer-open");
    if (page) page.inert = false;
    if (lastFocus && typeof lastFocus.focus === "function") {
      lastFocus.focus({ preventScroll: true });
    }
  }

  vClose.addEventListener("click", closeViewer);
  vPrev.addEventListener("click", function () { renderViewer(current - 1); });
  vNext.addEventListener("click", function () { renderViewer(current + 1); });

  vStage.addEventListener("click", function (e) {
    if (e.target === vStage && !moved) closeViewer();
  });

  document.addEventListener("keydown", function (e) {
    if (viewer.hidden) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeViewer();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      renderViewer(current - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      renderViewer(current + 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      renderViewer(0);
    } else if (e.key === "End") {
      e.preventDefault();
      renderViewer(visible.length - 1);
    } else if (e.key === "Tab") {
      var focusables = [vClose, vPrev, vNext].concat(Array.prototype.slice.call(vThumbs.children));
      var active = document.activeElement;
      var pos = focusables.indexOf(active);
      if (pos === -1) return;
      e.preventDefault();
      var nextPos = (pos + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length;
      focusables[nextPos].focus();
    }
  });

  /* swipe / drag navigation */
  var startX = null;
  var startY = null;
  var moved = false;

  viewer.addEventListener("pointerdown", function (e) {
    if (e.target.closest("button")) return;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
  });

  viewer.addEventListener("pointermove", function (e) {
    if (startX === null) return;
    if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) moved = true;
  });

  viewer.addEventListener("pointerup", function (e) {
    if (startX === null) return;
    var dx = e.clientX - startX;
    var dy = e.clientY - startY;
    startX = null;
    startY = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      renderViewer(current + (dx < 0 ? 1 : -1));
    }
  });

  viewer.addEventListener("pointercancel", function () {
    startX = null;
    startY = null;
  });

  /* ---------- boot ---------- */

  var resizeTimer = null;
  var lastWidth = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var w = wall.clientWidth;
      if (Math.abs(w - lastWidth) > 2) {
        lastWidth = w;
        renderWall();
      }
    }, 150);
  });

  newLayout(null);
  lastWidth = wall.clientWidth;
})();
