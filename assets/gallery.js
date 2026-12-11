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

  /* ---------- helpers ---------- */

  function rand(min, max) {
    return min + Math.random() * (max - min);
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

  /* Justified rows: keep adding photographs until the row, stretched across
     the full wall width, lands at a comfortable height. Every row therefore
     ends flush with the right edge, so the wall has no ragged gaps. */
  function justifyRows(order, W, gap, target) {
    function heightOf(items) {
      var sum = 0;
      for (var k = 0; k < items.length; k++) sum += items[k].ar;
      return (W - gap * (items.length - 1)) / sum;
    }

    var rows = [];
    var i = 0;
    while (i < order.length) {
      /* Small height variation per row keeps the rhythm from looking
         mechanical without opening gaps in the grid. */
      var goal = target * rand(0.94, 1.1);
      if (!rows.length) goal *= 1.08;

      var items = [];
      while (i < order.length) {
        items.push(order[i]);
        i++;
        if (heightOf(items) <= goal) break;
      }
      rows.push({ items: items });
    }

    /* A single photograph left alone in the last row would have to be huge
       to fill the width. Borrow one from the previous row instead. */
    if (rows.length > 1) {
      var last = rows[rows.length - 1];
      var prev = rows[rows.length - 2];
      if (last.items.length === 1 && prev.items.length > 1) {
        last.items.unshift(prev.items.pop());
      }
    }

    return rows;
  }

  /* ---------- plan ---------- */

  function makePlan(excludeNo) {
    var no = Math.floor(rand(1, 99));
    if (excludeNo && no === excludeNo) no = (no % 99) + 1;

    return {
      order: shuffle(photos),
      no: no
    };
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

    fig.append(btn);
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
    var W = wallWidth();
    var gap = getGap();
    var mobile = W < 600;
    var index = 0;

    if (mobile) {
      wall.classList.add("wall--mobile");
      /* Phone: one photograph per row at full width — no side gaps. */
      plan.order.forEach(function (photo) {
        var width = W;
        var height = Math.min(Math.round(width / photo.ar), 1100);
        var fig = buildFigure(photo, index, width, height);
        var row = document.createElement("div");
        row.className = "row";
        row.appendChild(fig);
        wall.appendChild(row);
        visible.push(photo);
        index++;
      });
    } else {
      wall.classList.remove("wall--mobile");
      /* Target height for a row; the packer adds photos until the row
         reaches this height when stretched to the full width. */
      var target = Math.min(Math.max(window.innerHeight * 0.34, 230), 380);
      /* Hard ceiling: a short final row must not stretch one photo into a
         billboard. Above this the row keeps the ceiling height and simply
         ends short instead of ballooning. */
      var maxRowH = Math.round(target * 1.35);
      var rows = justifyRows(plan.order, W, gap, target);

      rows.forEach(function (row) {
        var n = row.items.length;
        var sumAr = row.items.reduce(function (s, p) { return s + p.ar; }, 0);
        var h = Math.round((W - gap * (n - 1)) / sumAr);
        var widths;
        var used;

        if (h > maxRowH) {
          h = maxRowH;
          widths = row.items.map(function (p) { return Math.round(h * p.ar); });
        } else {
          /* Integer widths that add up to exactly the wall width, so the row
             is flush on both edges with no pixel gap at the end. */
          widths = row.items.map(function (p) { return Math.floor(h * p.ar); });
          used = widths.reduce(function (a, b) { return a + b; }, 0) + gap * (n - 1);
          widths[n - 1] = Math.max(60, widths[n - 1] + (W - used));
        }

        var el = document.createElement("div");
        el.className = "row";

        row.items.forEach(function (photo, i) {
          var fig = buildFigure(photo, index, widths[i], h, { delay: i * 70 });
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
  var vThumbs = document.getElementById("vThumbs");
  var vClose = document.getElementById("vClose");
  var vPrev = document.getElementById("vPrev");
  var vNext = document.getElementById("vNext");
  var vStage = document.getElementById("vStage");
  var current = 0;
  var lastFocus = null;
  var cache = {};

  /* Registered once, not re-bound on every render: re-assigning the same src
     does not fire load again, so a re-render could otherwise strip the photo
     and never bring it back. */
  vImg.addEventListener("load", function () {
    vImg.classList.add("is-ready");
  });
  vImg.addEventListener("error", function () {
    vImg.classList.add("is-ready");
  });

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

  /* Keep the active thumbnail in the middle of the strip. Measured from
     rectangles rather than offsetLeft so the end padding cannot skew it.
     Set directly instead of animated: a smooth scroll can be dropped when the
     tab is not painting, and centring the strip is not worth that risk. */
  function centerThumb() {
    var active = vThumbs.children[current];
    if (!active || viewer.hidden) return;
    var strip = vThumbs.getBoundingClientRect();
    var box = active.getBoundingClientRect();
    if (!strip.width) return;
    var delta = box.left + box.width / 2 - (strip.left + strip.width / 2);
    if (Math.abs(delta) < 1) return;
    vThumbs.scrollLeft += delta;
  }

  function markThumbs() {
    var thumbs = vThumbs.children;
    for (var i = 0; i < thumbs.length; i++) {
      thumbs[i].setAttribute("aria-current", i === current ? "true" : "false");
    }
    centerThumb();
  }

  function renderViewer(i) {
    if (!visible.length) return;
    current = (i + visible.length) % visible.length;
    var photo = visible[current];

    if (vImg.getAttribute("src") !== photo.src) {
      vImg.classList.remove("is-ready");
      vImg.setAttribute("src", photo.src);
    }
    vImg.alt = photo.alt;
    if (vImg.complete && vImg.naturalWidth) vImg.classList.add("is-ready");

    vIndex.textContent = pad(current + 1);
    vTotal.textContent = pad(visible.length);
    markThumbs();

    preload(visible[(current + 1) % visible.length]);
    preload(visible[(current - 1 + visible.length) % visible.length]);
  }

  function openViewer(i) {
    if (!visible.length) return;
    lastFocus = document.activeElement;
    current = i;
    viewer.hidden = false;
    renderViewer(i);
    document.body.classList.add("viewer-open");
    document.documentElement.classList.add("viewer-open");
    if (page) page.inert = true;
    vClose.focus({ preventScroll: true });
  }

  function closeViewer() {
    viewer.hidden = true;
    document.body.classList.remove("viewer-open");
    document.documentElement.classList.remove("viewer-open");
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

  /* Measured rather than assumed: the vertical scrollbar only appears once the
     wall has filled the page, which narrows this container. Always lay out from
     the width the wall really has so rows end flush with the page edge. */
  function wallWidth() {
    return Math.floor(wall.getBoundingClientRect().width);
  }

  var resizeTimer = null;
  var lastWidth = 0;

  function relayoutIfNarrower() {
    var w = wallWidth();
    if (w > 0 && Math.abs(w - lastWidth) > 1) {
      lastWidth = w;
      renderWall();
    }
  }

  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(relayoutIfNarrower, 150);
  });

  newLayout(null);
  lastWidth = wallWidth();

  /* One more pass after the first paint catches the scrollbar settling in. */
  window.requestAnimationFrame(function () {
    window.requestAnimationFrame(relayoutIfNarrower);
  });

  if (typeof window.ResizeObserver !== "undefined") {
    new window.ResizeObserver(function () {
      relayoutIfNarrower();
    }).observe(wall);
  }
})();
