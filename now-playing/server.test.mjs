import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, idleSnapshot } from "./server.mjs";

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
