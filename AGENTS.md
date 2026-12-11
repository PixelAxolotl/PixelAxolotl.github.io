# Project notes

Static site for PixelAxolotl (GitHub Pages, custom domain `pixel.runs-on.dev`).
Plain HTML files at the root, assets in `assets/`.

## Design language

The written spec for the whole visual system — colour, type, layout, components,
motion rhythm, accessibility and the new-page checklist — is in
**`design-language.md`**. Read it before changing styles or adding a page.

One editorial system for the whole site, defined in `assets/site.css`:

- warm paper background + generated grain, ink type (#2a171b), one rose accent (#a84554)
- Fraunces for display / titles, Nunito for reading, Indie Flower for the signature
- hairline rules, small-caps labels with numbers, generous white space
- shared shell on every page: `.site-head` (brand + 5-link nav, `aria-current="page"`
  on the active page), `.hero` / `.eyebrow` / `.standfirst`, `.block` sections,
  `.ledger` link lists, `.facts` definition grid, `.quote`, `.actions`, `.site-foot`
- animations are AOS 2.3.4 from unpkg, initialised by `assets/site.js`.
  `data-aos` goes on each **leaf** element (eyebrow, h1, paragraph, row, card)
  with its own `data-aos-delay` — never on `main`, a `section` or a wrapper div.
  The delay ladder is in `design-language.md` §6.

`assets/style.css` is the old pink "card" theme. No page references it any more;
it is kept only so old cached/bookmarked markup still has something to load.

Adding a page: copy the head block from `AboutMe.html` (fonts, `aos.css`,
`site.css`), reuse `.site-head` / `.site-foot`, set `aria-current="page"` on its
nav link, and include `aos.js` + `assets/site.js` at the bottom. Use `.block`
with `.block__num` + `h2`, `.prose` for body text, `.ledger` for link lists and
`.actions` for buttons. 404 pages skip the fade on purpose so the message is
instant.

## Gallery (`Gallery.html`)

The photo wall is the most customised page and adds `assets/gallery.css` +
`assets/gallery.js` on top of `site.css`.

- Photo list is the JSON block `#photo-data` inside `Gallery.html`; each entry needs
  `src`, `w`, `h`, `title`, `cat`, `alt`. Files live in `assets/gallery/`.
  The real pixel dimensions matter: rows are sized from the aspect ratio so
  nothing is cropped.
- Every page load builds a new arrangement: shuffled order packed into justified
  rows, with an "arrangement" number shown in the toolbar. There is deliberately
  no reshuffle button: the edit is new on load (and on a real resize), not on demand.
- Rows are *justified*: photos are added to a row until it fills the full wall
  width at a target height (~34% of viewport, clamped 230–380px), then the widths
  are rounded so each row ends flush against the right edge. That is what keeps
  the wall free of ragged gaps and stray empty blocks. No row is left with a
  single photo unless it is wide enough to fill the width on its own, and a lone
  last photo borrows a partner from the row above.
- Every row starts at the same left edge; there is no centring, end-alignment or
  vertical drop variation.
- Below 600px the wall goes to one photo per row at full width.
- The gallery has its own AOS handling inside `gallery.js` (same guards as
  `site.js`): attributes are stripped if the script is blocked, and the library is
  skipped for `prefers-reduced-motion` because AOS's own `disable` option leaves
  elements at opacity 0.
- Rebuilding on resize keeps the photo you were looking at in place, and frames
  that already animated do not fade in a second time.
- Viewer: arrow keys / swipe / thumbnails / Esc, counter, focus trap, `inert` on
  the page behind it. Click the dark area to close (a completed swipe does not
  close it). Deliberately picture-only: no caption, title or category text under
  the enlarged photo, and the wall itself has no `<figcaption>` labels. The
  thumbnail strip spans the full viewer width and `centerThumb()` scrolls the
  active thumbnail to the middle on every change (end padding of half a
  thumbnail lets the first and last ones centre too).

Screenshots of the pages are in `artifacts/` (not used by the site).

## Other pages

- `RandomStuff.html` — quote generator; `RamdomStuff.html` (typo URL) redirects to it.
- `LocationCheck_RandomQuotes.html` — geo check, then redirects to the random page
  or to the "not available" page. `?debug=MY` previews the blocked state.
- `404.html` and `404 Not Found.html` — same styled page; GitHub Pages wants
  `404.html`, the geo check links to the spaced filename.
- `assets/Smt.html` — small side page, uses `../`-relative asset paths.
