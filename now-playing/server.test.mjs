import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, idleSnapshot, renderSvg, renderGithubSvg, describeEvent, ago, latestEvent } from "./server.mjs";

test("nothing playing", () => {
  assert.equal(normalize(null).playing, false);
  assert.equal(normalize({}).playing, false);
});

test("track with album art", () => {
  const s = normalize({
    is_playing: true,
    progress_ms: 42000,
    item: {
      id: "abc",
      name: "Song",
      type: "track",
      duration_ms: 200000,
      artists: [{ name: "A" }, { name: "B" }],
      album: { name: "Album", images: [{ url: "https://i.scdn.co/image/x" }] },
      external_urls: { spotify: "https://open.spotify.com/track/abc" },
    },
  });
  assert.equal(s.playing, true);
  assert.equal(s.track.name, "Song");
  assert.deepEqual(s.track.artists, ["A", "B"]);
  assert.equal(s.track.image, "https://i.scdn.co/image/x");
  assert.equal(s.progressMs, 42000);
});

test("picks a medium album image", () => {
  const s = normalize({
    is_playing: true,
    item: {
      name: "Song",
      type: "track",
      album: { images: [{ url: "big", width: 640 }, { url: "mid", width: 300 }, { url: "small", width: 64 }] },
    },
  });
  assert.equal(s.track.image, "mid");
});

test("episode uses show and its own images", () => {
  const s = normalize({
    is_playing: true,
    item: { name: "Ep", type: "episode", show: { name: "Pod" }, images: [{ url: "https://i.scdn.co/image/pod" }] },
  });
  assert.deepEqual(s.track.artists, ["Pod"]);
  assert.equal(s.track.album, "Pod");
  assert.equal(s.track.image, "https://i.scdn.co/image/pod");
});

test("idle keeps the last track", () => {
  const last = normalize({
    is_playing: true,
    progress_ms: 1000,
    item: { name: "Song", type: "track", duration_ms: 200000, artists: [{ name: "A" }] },
  });
  const idle = idleSnapshot(last);
  assert.equal(idle.playing, false);
  assert.equal(idle.stale, true);
  assert.equal(idle.track.name, "Song");
  assert.equal(idle.progressMs, 200000);
  assert.equal(idleSnapshot(null).track, undefined);
});

test("svg shows the playing track", () => {
  const svg = renderSvg({
    playing: true,
    progressMs: 42000,
    fetchedAt: Date.now(),
    track: { name: "Song", artists: ["A", "B"], durationMs: 210000 },
  });
  assert.match(svg, /NOW PLAYING/);
  assert.match(svg, />Song</);
  assert.match(svg, />A, B</);
  assert.doesNotMatch(svg, /y="90"/);
});

test("svg shows last played without a bar", () => {
  const svg = renderSvg({
    stale: true,
    playing: false,
    progressMs: 210000,
    track: { name: "Song", artists: ["A"], durationMs: 210000 },
  });
  assert.match(svg, /LAST PLAYED/);
  assert.match(svg, /Not playing right now/);
  assert.doesNotMatch(svg, /y="90"/);
});

test("svg escapes and clips text", () => {
  const svg = renderSvg({
    playing: true,
    progressMs: 0,
    fetchedAt: Date.now(),
    track: { name: '<Song & "x">', artists: ["A"], durationMs: 1000 },
  });
  assert.match(svg, /&lt;Song &amp; &quot;x&quot;&gt;/);
  const long = renderSvg({
    playing: false,
    progressMs: 0,
    track: { name: "x".repeat(50), artists: [], durationMs: 1000 },
  });
  assert.match(long, /…/);
});

test("svg idle shows sleeping", () => {
  const svg = renderSvg({ playing: false, fetchedAt: Date.now() });
  assert.match(svg, /IDLE/);
  assert.match(svg, /Sleeping\.\.\./);
  assert.match(svg, /Nothing playing right now/);
});

test("svg inlines album art when provided", () => {
  const art = "data:image/jpeg;base64,AAAA";
  const svg = renderSvg({
    playing: true,
    progressMs: 42000,
    fetchedAt: Date.now(),
    track: { name: "Song", artists: ["A"], durationMs: 210000, image: "https://i.scdn.co/image/x" },
  }, art);
  assert.match(svg, /<image href="data:image\/jpeg;base64,AAAA"/);
  assert.match(svg, /clip-path="url\(#artClip\)"/);
  assert.match(svg, /x="120" y="65"/);
});

test("svg without art keeps compact layout", () => {
  const svg = renderSvg({
    playing: true,
    progressMs: 42000,
    fetchedAt: Date.now(),
    track: { name: "Song", artists: ["A"], durationMs: 210000, image: "https://i.scdn.co/image/x" },
  });
  assert.doesNotMatch(svg, /<image /);
  assert.match(svg, /x="20" y="65"/);
  assert.doesNotMatch(svg, /y="90"/);
});

test("github push event renders latest activity", () => {
  const svg = renderGithubSvg({
    type: "PushEvent",
    repo: { name: "PixelAxolotl/PixelAxolotl.github.io" },
    created_at: new Date(Date.now() - 125000).toISOString(),
    payload: { size: 2, commits: [{ message: "Add album art\nbody line" }] },
  });
  assert.match(svg, /LATEST ACTIVITY/);
  assert.match(svg, />PixelAxolotl.github.io</);
  assert.match(svg, /Pushed 2 commits · Add album art/);
  assert.match(svg, /2m ago/);
  assert.match(svg, /github\.com\/PixelAxolotl/);
});

test("github push without commit details uses the branch", () => {
  const e = { type: "PushEvent", repo: { name: "PixelAxolotl/ivLyrics" }, payload: { ref: "refs/heads/main" } };
  assert.deepEqual(describeEvent(e), { title: "ivLyrics", detail: "Pushed to main" });
});

test("latest event sorts out-of-order events", () => {
  const list = [
    { type: "PushEvent", created_at: "2026-12-06T07:03:10Z", repo: { name: "PixelAxolotl/ivLyrics" } },
    { type: "PushEvent", created_at: "2026-12-06T08:31:22Z", repo: { name: "PixelAxolotl/PixelAxolotl.github.io" } },
  ];
  assert.equal(latestEvent(list).repo.name, "PixelAxolotl/PixelAxolotl.github.io");
  assert.equal(latestEvent([]), null);
});

test("github describes pull requests", () => {
  const e = {
    type: "PullRequestEvent",
    repo: { name: "PixelAxolotl/site" },
    payload: { action: "opened", pull_request: { number: 7, title: "Fix card" } },
  };
  assert.deepEqual(describeEvent(e), { title: "site", detail: "Opened PR #7 · Fix card" });
});

test("github empty state", () => {
  const svg = renderGithubSvg(null);
  assert.match(svg, /No public activity yet/);
  assert.match(svg, /Check back later/);
});

test("ago handles minutes and days", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  assert.equal(ago("2026-12-06T11:58:00Z", now), "2m ago");
  assert.equal(ago("2026-12-04T12:00:00Z", now), "2d ago");
});
