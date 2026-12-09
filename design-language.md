# Design language

How the PixelAxolotl site looks, reads and moves. Every page follows this so the
site feels like one publication rather than a set of pages.

**Everything here is implemented in `assets/site.css`** (plus `assets/gallery.css`
for the photo wall). Use those classes instead of writing new styles.

---

## 1. The idea

An independent photo magazine, printed on warm paper. Photography leads; type is
large, quiet and confident; the interface stays out of the way. One accent
colour, hairline rules instead of boxes, and small numbered labels that make the
site feel catalogued and deliberate.

Think: a gallery catalogue or a photo annual, not a link-tree page.

**Three rules that keep it coherent**

1. Paper, not screens. Warm off-white ground, dark ink text, no pure white or black.
2. One accent. Rose marks what matters — italics, numbers, links, the active nav
   item. Everything else is ink or muted ink.
3. Rules do the work. Sections are separated by 1px hairlines, not cards,
   shadows or rounded panels.

---

## 2. Colour

| Token | Value | Use |
| --- | --- | --- |
| `--paper` | `#f4e9e4` | page ground (mid stop of the body gradient) |
| `--paper-deep` | `#eddbd5` | image placeholders, empty media |
| `--ink` | `#2a171b` | headlines, primary text |
| `--ink-soft` | `#6a5156` | body copy, labels, secondary text |
| `--rose` | `#a84554` | accent: italic display words, numbers, active nav, links |
| `--rose-bright` | `#c9606f` | accent on dark grounds (viewer) |
| `--line` | `rgba(42,23,27,.18)` | section rules, borders |
| `--line-soft` | `rgba(42,23,27,.10)` | captions, minor divisions |
| `--cream` | `#f9efea` | text and buttons on the dark viewer |

The page background is three soft radial washes plus a vertical gradient, with a
generated grain overlay (`body::after`, multiply, 22% opacity). Never put content
on a flat `#fff` panel.

Contrast: ink on paper is ≈ 13:1; `--ink-soft` on paper ≈ 5.4:1; rose on paper
≈ 4.8:1. Don't use rose for long body copy.

---

## 3. Typography

| Role | Family | Weights | Notes |
| --- | --- | --- | --- |
| Display / headings | **Fraunces** | 300–500, italic 400 | optical size 120, tracking −0.03em on `h1` |
| Reading / UI | **Nunito** | 400, 600, 700, 800 | UI labels use 800 + 0.17em tracking, uppercase |
| Signature | **Indie Flower** | 400 | only for the `— PixelAxolotl` sign-off |

### Scale

| Element | Size | Line height | Treatment |
| --- | --- | --- | --- |
| `h1` | `clamp(2.9rem, 7.4vw, 5.4rem)` | 0.9 | Fraunces 300, one word in `<em>` rose italic |
| Gallery `h1` | `clamp(3.5rem, 9.8vw, 7.9rem)` | 0.85 | two lines, `Selected / frames` |
| `h2` (section) | `clamp(1.45rem, 2.5vw, 2rem)` | 1.1 | Fraunces 400, optional `<em>` in rose |
| `.ledger__title` | `clamp(1.4rem, 2.6vw, 2rem)` | 1.1 | Fraunces 400 |
| Body / `.prose` | `clamp(.96rem, 1.1vw, 1.02rem)` | 1.75 | Nunito 400, `--ink-soft`, measure 62ch |
| `.standfirst` | `clamp(.98rem, 1.15vw, 1.06rem)` | 1.68 | hero intro, max 34ch in wide heroes |
| `.eyebrow` | 0.64rem | — | 800, 0.2em tracking, uppercase, rose, with a trailing rule |
| `.meta` | 0.64rem | — | 800, 0.17em tracking, uppercase |
| `.sig` | 1.3rem | 1 | Indie Flower, rose |
| `.quote` | `clamp(1.4rem, 3.4vw, 2.35rem)` | 1.25 | Fraunces 300 italic |

### Copy rules

- Headline pattern: short noun + one italic rose word — "Selected *frames*",
  "About *me*", "Random *stuff*".
- Every page opens with an `.eyebrow` label, then the headline, then one
  standfirst paragraph of 1–2 sentences.
- Sign the hero with `<span class="sig">— PixelAxolotl</span>`. Once per page.
- Sentence case for body. Numbered sections are `01`, `02`… in `.block__num`.
- Em dashes with spaces (` — `), curly quotes in prose, straight quotes in code.
- Write first person, short sentences, no marketing adjectives.

---

## 4. Layout

```
page (max 1120px, 1320px on the gallery)
├── site-head      brand + nav, hairline underneath
├── hero           eyebrow, h1, standfirst, sig  (optionally split with a portrait)
├── block  × n     numbered sections, hairline between
├── site-foot      small print + links, hairline above
```

- Page padding: `clamp(18px, 4vw, 52px)` sides, `clamp(40px, 6vw, 72px)` bottom.
- Vertical rhythm: blocks use `clamp(24px, 3.2vw, 38px)` top/bottom padding.
- Reading measure is capped (`--measure: 62ch`); never let prose span the full width.
- The masthead sits on the `--line` rule; nothing floats or overlaps it.

### Page archetypes

| Archetype | Pages | Shape |
| --- | --- | --- |
| Index | `index.html` | split hero + numbered `.ledger` of destinations + now playing |
| Profile | `AboutMe.html` | split hero, drop-cap lede, `.facts` table, short prose blocks |
| Catalogue | `Projects.html` | wide hero, `.repo-grid` of hairline-separated entries |
| Feature | `Gallery.html` | wide editorial hero, generative photo wall, viewer |
| One-off | `RandomStuff.html`, `LocationCheck…`, `404` | wide hero + one statement + actions |
| Utility | `RamdomStuff.html`, `assets/Smt.html` | same shell, minimal content |

---

## 5. Components

### Site head

```html
<header class="site-head">
  <a class="brand" href="index.html">Pixel<em>Axolotl</em></a>
  <nav class="site-nav" aria-label="Main">
    <a href="index.html" aria-current="page">Home</a>
    <a href="AboutMe.html">About</a>
    <a href="Gallery.html">Gallery</a>
    <a href="Projects.html">Projects</a>
    <a href="LocationCheck_RandomQuotes.html">Random</a>
  </nav>
</header>
```

Nav labels are single words, uppercase, 0.66rem. Exactly one link carries
`aria-current="page"`; it gets a rose dot and underline. **Random always points
at the location gate**, never straight at `RandomStuff.html`.

### Hero

```html
<section class="hero hero--split">
  <div>
    <p class="eyebrow" data-aos="fade-right">Profile</p>
    <h1 data-aos="fade-up" data-aos-delay="70">About <em>me</em></h1>
    <p class="standfirst" data-aos="fade-up" data-aos-delay="150">…</p>
    <span class="sig" data-aos="fade-up" data-aos-delay="240">— PixelAxolotl</span>
  </div>
  <img class="portrait" src="assets/axolotl.1.png" alt="PixelAxolotl avatar" data-aos="zoom-in" data-aos-delay="180">
</section>
```

Modifiers: `hero--wide` (no measure cap, for catalogue pages), `hero--split`
(text + portrait), `hero--gallery` (gallery only).

### Block

```html
<section class="block" aria-labelledby="bio-title">
  <div class="block__head" data-aos="fade-up">
    <span class="block__num">01</span>
    <h2 id="bio-title">Short <em>bio</em></h2>
  </div>
  <p class="prose">…</p>
</section>
```

Use `.block--flush` when the section follows a hero toolbar and should not add
top padding. Always give the `h2` an id and point `aria-labelledby` at it.

### Ledger (link list)

Rows, not cards: number, title, one-line description, arrow.

```html
<ol class="ledger">
  <li>
    <a class="ledger__row" href="Gallery.html" data-aos="fade-up" data-aos-delay="120">
      <span class="ledger__num">02</span>
      <span class="ledger__body">
        <span class="ledger__title">Gallery</span>
        <span class="ledger__desc">Nine photographs, rearranged every visit.</span>
      </span>
      <span class="ledger__arrow" aria-hidden="true">→</span>
    </a>
  </li>
</ol>
```

Hover: subtle rose wash, 10px indent, arrow slides 5px. The arrow is decorative.

### Facts (definition grid)

```html
<dl class="facts">
  <dt data-aos="fade-up" data-aos-delay="0">Location</dt>
  <dd data-aos="fade-up" data-aos-delay="20">Based in Malaysia</dd>
</dl>
```

Two columns (label 120–168px / value), collapsing to stacked rows on phones.
Each row animates together with a 40ms stagger down the list.

### Quote

```html
<blockquote class="quote" data-aos="fade-up">
  Stay hydrated like an axolotl. 💧
  <span class="quote__source">No. 01 — from the random pile</span>
</blockquote>
```

Large Fraunces italic with an oversized rose opening quote. Source is small
uppercase Nunito. Use for statements, not for legal or explanatory copy.

### Actions

```html
<div class="actions">
  <a class="action" href="Gallery.html" data-aos="fade-up">Gallery <span aria-hidden="true">→</span></a>
  <button class="action action--rose" type="button" data-aos="fade-up" data-aos-delay="70">New quote</button>
</div>
```

Pill buttons, 1px ink border, uppercase 0.68rem, 800. Default fills ink on hover;
`--rose` variant is rose-outlined and rose-filled for the primary action on a
page. One `--rose` button per view.

### Toolbar / meta

```html
<div class="toolbar" data-aos="fade-in">
  <p class="meta">
    <span><b>9</b> frames</span>
    <span class="sep" aria-hidden="true">·</span>
    <span>Arrangement <b>23</b></span>
    <span class="meta-note">new edit on every visit</span>
  </p>
</div>
```

Used directly under a hero to state facts about the page. `meta-note` is the one
italic rose annotation; it hides below 460px.

### Repo entry

Hairline-separated article: name (Fraunces link) + status dot, description,
then a meta line with language dot, stars, fork flag and last push. No cards, no
shadows, no background fills.

### Now playing

Album art (58px square, hairline ring) + rose label + Fraunces title + artist +
2px progress bar. Sits on a top rule. Falls back to `.np-idle` italic line when
nothing is playing.

### Photo wall (gallery only)

Justified rows sized from each photo's real aspect ratio (no cropping), numbered
italic captions, category label. 1–4 photos per row; four-across strips break
into duos under 1000px; one photo per row under 600px. Layout is regenerated on
every load — see `assets/gallery.js` and `AGENTS.md`.

### Viewer (gallery only)

Near-black ground (`#160e11`) with a rose-tinted glow and grain. Cream type.
Counter top-left, close top-right, arrows at the edges, caption + thumbnails
along the bottom. This is the only dark surface on the site; it exists so
photographs are judged against black, not paper.

### Footer

```html
<footer class="site-foot">
  <p>© 2026 PixelAxolotl · made by hand</p>
  <nav aria-label="Footer">
    <a href="https://github.com/PixelAxolotl" rel="noopener">GitHub</a>
    <a href="index.html">Home</a>
    <a href="#top">Back to top ↑</a>
  </nav>
</footer>
```

Small, quiet, uppercase links. Never a second full nav.

---

## 6. Motion — per element, with its own delay

**The rule: nothing fades in as a page or as a section.** Every piece of content
enters on its own, in reading order, a beat after the thing above it. A visitor
should be able to point at any element and say "that one arrived *then*".

There is no page-wide fade and no section-wide fade. `data-aos` is never put on
`body`, `main`, or a `<section>` wrapper. It goes on the **leaf element that
actually contains the content** — the eyebrow, the headline, the paragraph, the
sign-off, the portrait, the individual list rows, the individual cards, the
individual table rows.

The library is AOS 2.3.4, initialised from `assets/site.js` (the gallery uses its
own copy inside `assets/gallery.js` with the same settings):

| Setting | Value |
| --- | --- |
| duration | `700ms` |
| easing | `cubic-bezier(0.2, 0.7, 0.2, 1)` |
| offset | `60px` (starts just after it enters the viewport) |
| once | `true` (never re-hides on scroll up) |

### 6.1 Wrong vs right

```html
<!-- ✗ WRONG — one fade for the whole page -->
<main data-aos="fade-up">
  <section data-aos="fade-up">
    <h1>About me</h1>
    <p>...</p>
  </section>
</main>

<!-- ✗ ALSO WRONG — one fade for the whole hero/section -->
<section class="hero" data-aos="fade-up">
  <p class="eyebrow">Profile</p>
  <h1>About me</h1>
  <p class="standfirst">...</p>
</section>

<!-- ✓ RIGHT — each element carries its own animation and delay -->
<section class="hero hero--split">
  <div>
    <p class="eyebrow"    data-aos="fade-right">Profile</p>
    <h1                   data-aos="fade-up" data-aos-delay="70">About <em>me</em></h1>
    <p class="standfirst" data-aos="fade-up" data-aos-delay="150">...</p>
    <span class="sig"     data-aos="fade-up" data-aos-delay="240">— PixelAxolotl</span>
  </div>
  <img class="portrait"   data-aos="zoom-in" data-aos-delay="180" ...>
</section>
```

Only the elements listed get attributes — the wrapping `div` and `section` stay
inert so their children can move independently inside them.

**Allowed group wrappers.** Three containers animate as one unit because they
read as a single item, not as a section:

| Wrapper | Why it is one element |
| --- | --- |
| `.block__head` | the section number and its `h2` are one heading |
| `.toolbar` | the meta strip is one line of facts; a slide would fight its rule |
| gallery `.standfirst` | holds the long/short intro that swaps at breakpoints, plus the sig |

Nothing else: no `main`, no `body`, no `<section>`, no generic layout `div`.

### 6.2 Direction vocabulary

Three directions, and each has one job. Don't invent new ones.

| `data-aos` | Used for | Why |
| --- | --- | --- |
| `fade-right` | `.eyebrow` labels | the label "opens" the page from the left margin |
| `fade-up` | everything else (headlines, copy, rows, cards, buttons, facts) | the default reading motion |
| `zoom-in` | `.portrait` only | a face/avatar settling into place |

`fade-in` appears only on the toolbar/meta strip, where a slide would fight the
hairline rule it sits on.

### 6.3 The delay ladder

Delays are cumulative down the page, not random. Each group has its own ladder,
and the counter resets when a new group begins.

**Hero group**

| Order | Element | Animation | Delay |
| --- | --- | --- | --- |
| 1 | `.eyebrow` | `fade-right` | `0` |
| 2 | `h1` | `fade-up` | `70` |
| 3 | `.standfirst` | `fade-up` | `150` |
| 4 | `.sig` | `fade-up` | `240` |
| — | `.portrait` beside the hero | `zoom-in` | `180` |

**Block group**

| Order | Element | Animation | Delay |
| --- | --- | --- | --- |
| 1 | `.block__head` (number + h2) | `fade-up` | `0` |
| 2 | body copy (`.prose`, `.lede`) | `fade-up` | `60–70` |
| 3 | `.note` under body copy | `fade-up` | `140` |
| 2 | `.ledger__row` / `.action` / repo card | `fade-up` | `60, 120, 180, 240…` (+60–70 each) |
| 1 | `.facts` row (`dt` + `dd`) | `fade-up` | `0/20, 40/60, 80/100…` (+40 each row) |
| 1 | gallery frame | `fade-up` | `+70` across each row |

Rules for the ladder:

- **Step size is 60–70ms** for items in a list or a row of buttons; **40ms** for
  dense table rows. Keep the same step for a whole group so it reads as a rhythm.
- **Cap the visible stagger.** Past about 8 items the delay stops growing
  (`Math.min(i, 8) * 60`) — the tail should not sit waiting while the user scrolls.
- **Never exceed ~300ms** for a single element's delay. By the time the last hero
  line has arrived the page must already feel settled.
- **Reset the counter at each group.** A new hero or `.block` starts its own
  ladder at `0` again — it is a new movement, revealed when it scrolls into view.
- **Delays are relative, not absolute.** Because AOS reveals on scroll, the
  numbers say "this arrives 70ms after it is reached", not "70ms after page load".

### 6.4 Worked example — a full hero

```html
<section class="hero hero--split">

  <div>
    <p class="eyebrow" data-aos="fade-right">Profile</p>

    <h1 data-aos="fade-up" data-aos-delay="70">
      About <em>me</em>
    </h1>

    <p class="standfirst" data-aos="fade-up" data-aos-delay="150">
      PixelAxolotl — Thor Zheng He · they/she/him. ...
    </p>

    <span class="sig" data-aos="fade-up" data-aos-delay="240">— PixelAxolotl</span>
  </div>

  <img class="portrait" src="assets/axolotl.1.png" alt="PixelAxolotl avatar"
       data-aos="zoom-in" data-aos-delay="180">

</section>
```

Timeline as the hero enters: eyebrow slides in at 0 → headline rises at 70ms →
standfirst rises at 150ms → portrait zooms at 180ms → signature at 240ms. Five
separate arrivals inside 240ms, all finishing by ~1s.

### 6.5 Worked example — a list and a table

```html
<!-- Index / 404 link list: each row is its own element.
     The .block__head above is at 0, so the rows carry on from 60. -->
<div class="block__head" data-aos="fade-up" data-aos-delay="0">…</div>
<a class="ledger__row" href="AboutMe.html"   data-aos="fade-up" data-aos-delay="60">…</a>
<a class="ledger__row" href="Gallery.html"   data-aos="fade-up" data-aos-delay="120">…</a>
<a class="ledger__row" href="Projects.html"  data-aos="fade-up" data-aos-delay="180">…</a>
<a class="ledger__row" href="LocationCheck_RandomQuotes.html"
                          data-aos="fade-up" data-aos-delay="240">…</a>

<!-- Facts table: the label and its value arrive together, then the next row -->
<dt data-aos="fade-up" data-aos-delay="0">Location</dt>
<dd data-aos="fade-up" data-aos-delay="20">Based in Malaysia</dd>
<dt data-aos="fade-up" data-aos-delay="40">Study</dt>
<dd data-aos="fade-up" data-aos-delay="60">Prof</dd>
```

### 6.6 Content that appears later (JS-injected)

Anything built after load must follow the same ladder, and AOS must be told about
the new nodes:

```js
// repo cards, after grid.innerHTML = ...
if (window.AOS && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  grid.querySelectorAll(".repo").forEach(function (el, i) {
    el.setAttribute("data-aos", "fade-up");
    el.setAttribute("data-aos-delay", String(Math.min(i, 8) * 60));
  });
  AOS.refreshHard();
}
```

The same pattern applies to the gallery wall: frames are given `fade-up` with a
70ms step across each row after the wall is rebuilt.

### 6.7 Principles

- One direction per element, chosen from the three in 6.2.
- Small delays only; the stagger is a detail, not a performance.
- Nothing waits for a click, a hover, or a timer to begin.
- No animation carries meaning. If it were removed, no information would be lost.
- Hover/transition timings are separate: 150–250ms for links and buttons, 900ms
  for the gallery image zoom.

### 6.8 Guard rails (do not remove)

- **Missing CDN:** if the AOS script fails to load, `assets/site.js` (and the
  gallery's copy) strip every `data-aos*` attribute so the AOS stylesheet cannot
  leave content stuck at `opacity: 0`.
- **Reduced motion:** `prefers-reduced-motion: reduce` skips AOS entirely rather
  than using AOS's `disable` option, which leaves elements invisible. CSS also
  zeroes hover transitions.
- **Print:** every `[data-aos]` is forced visible.
- **Re-registration:** call `AOS.refreshHard()` after injecting cards or
  rebuilding the wall, or the new elements never animate.
- **No `data-aos` on a container.** If a section fades as a unit, this pattern is
  broken — check the wrapper before the leaf. The only exceptions are the three
  group wrappers listed in 6.1.

## 7. Accessibility

- Every page starts with a `.skip-link` to `#main` (gallery: `#wall`).
- Exactly one `aria-current="page"` in the nav.
- Focus is always visible: 2px rose outline with 3px offset on links/buttons;
  the gallery viewer traps focus and marks the page behind it `inert`.
- Decorative glyphs (`→`, `★`, `✕`, `✨`) carry `aria-hidden="true"`.
- Live regions: the quote (`aria-live="polite"`), repo grid, gallery status.
- Text never sits on photography; the dark viewer is the only place cream text
  appears on a dark ground, and it is 14:1 contrast.
- Hit targets: 36–44px minimum; the gallery viewer arrows stay ≥36px on phones.

---

## 8. Do / Don't

**Do**

- Separate with a 1px `--line`; group with space, not a box.
- Let the headline be the biggest thing on the page.
- Use rose for one idea at a time: an italic word, a number, a status, a link.
- Keep body copy at 62ch and `--ink-soft`.
- Reuse `.block`, `.ledger`, `.facts`, `.quote`, `.actions` before inventing.
- Animate each element separately with the delay ladder in 6.3 — eyebrow, then
  headline, then copy, then items, each 40–70ms behind the last.

**Don't**

- Don't reintroduce the pink "card" look (rounded panels, drop shadows, centred
  everything) — `assets/style.css` is legacy and unused.
- Don't add a second accent colour, gradients on text, or glow effects.
- Don't use all-caps for sentences — only for small labels.
- Don't animate a whole page, a whole section, or a wrapper `div` as one block;
  `data-aos` belongs on the element that holds the content.
- Don't link the nav "Random" item straight to `RandomStuff.html`; it must pass
  through `LocationCheck_RandomQuotes.html`.
- Don't crop gallery photographs to a grid ratio; the layout follows the image.
- Don't stack a box on a box: no bordered card inside a bordered section.

---

## 9. New page checklist

1. Copy the `<head>` from `AboutMe.html`: fonts, `aos.css`, `site.css`.
2. Add `.skip-link`, then `.page` → `.site-head` → `main#main` → `.site-foot`.
3. Mark the nav item `aria-current="page"`; "Random" links to the gate.
4. Build `hero` (eyebrow → h1 with one `<em>` → standfirst → `.sig`) and 1–3
   `.block` sections with `.block__num` + `h2` + `.prose`.
5. Add `data-aos` to each **leaf** element (never `main`, a `section` or a
   wrapper `div`) using the delay ladder in 6.3.
6. Include `aos.js` then `assets/site.js` before `</body>`.
7. Check at 1440 / 1024 / 768 / 390 / 320px: no horizontal scroll, nothing
   left invisible, focus visible, one `h1`.
8. Add a line to `AGENTS.md` if the page introduces a new pattern.

---

## 10. Files

| File | Role |
| --- | --- |
| `assets/site.css` | the entire design system: tokens, shell, type, components |
| `assets/site.js` | AOS init + fallback guards for content pages |
| `assets/gallery.css` | photo wall + dark viewer, layered on `site.css` |
| `assets/gallery.js` | generative layout, viewer logic, gallery motion |
| `assets/style.css` | legacy pink theme, no longer referenced |
| `artifacts/` | screenshots used for review, not part of the site |

## 11. Known limits

- The viewer and login-free pages have no theme toggle: the design is warm paper
  by intent, and the gallery viewer is deliberately dark.
- Long-form prose has only been used up to a few paragraphs; very long articles
  would need a table of contents and a wider measure decision.
- The live now-playing strip and GitHub list need their external services; on a
  disconnected network the page shows its idle/snapshot state, which is expected.
