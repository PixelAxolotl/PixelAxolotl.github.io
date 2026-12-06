import http from "node:http";
import { pathToFileURL } from "node:url";

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const NOW_URL = "https://api.spotify.com/v1/me/player/currently-playing";
const POLL_MS = 15_000;

// Maps a currently-playing response to what the site renders.
export function normalize(j) {
  const it = j?.item;
  if (!it) return { playing: false, fetchedAt: Date.now() };
  const images = it.album?.images ?? it.images ?? [];
  return {
    playing: Boolean(j.is_playing),
    progressMs: j.progress_ms ?? 0,
    fetchedAt: Date.now(),
    track: {
      id: it.id ?? null,
      name: it.name ?? "",
      artists: it.artists?.map((a) => a.name) ?? (it.show ? [it.show.name] : []),
      album: it.album?.name ?? it.show?.name ?? null,
      image: images[0]?.url ?? null,
      url: it.external_urls?.spotify ?? null,
      durationMs: it.duration_ms ?? null,
      type: it.type ?? "track",
    },
  };
}

// What to serve when Spotify says nothing is playing.
export function idleSnapshot(last) {
  return last
    ? { playing: false, stale: true, fetchedAt: Date.now(), progressMs: last.track.durationMs ?? last.progressMs, track: last.track }
    : { playing: false, fetchedAt: Date.now() };
}

function start() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const initialRefresh = process.env.SPOTIFY_REFRESH_TOKEN;
  const port = Number(process.env.PORT ?? 8888);
  const allowOrigin = process.env.ALLOW_ORIGIN ?? "https://pixel.runs-on.dev,http://pixel.runs-on.dev,https://pixelaxolotl.github.io";

  const missing = Object.entries({
    SPOTIFY_CLIENT_ID: clientId,
    SPOTIFY_CLIENT_SECRET: clientSecret,
    SPOTIFY_REFRESH_TOKEN: initialRefresh,
  }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.error(`Missing env: ${missing.join(", ")}. Run token.mjs first.`);
    process.exit(1);
  }

  let accessToken = null;
  let accessExpiresAt = 0;
  let refreshToken = initialRefresh;
  let snapshot = { playing: false, fetchedAt: Date.now() };
  let last = null;
  let lastError = null;

  async function accessTokenNow() {
    if (accessToken && Date.now() < accessExpiresAt - 60_000) return accessToken;
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        authorization: `Basic ${basic}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
    });
    if (!res.ok) throw new Error(`spotify token: ${res.status} ${await res.text()}`);
    const j = await res.json();
    accessToken = j.access_token;
    accessExpiresAt = Date.now() + j.expires_in * 1000;
    // shortcut: a rotated refresh token is kept in memory only; add a writable token file if Spotify starts rotating.
    if (j.refresh_token) refreshToken = j.refresh_token;
    return accessToken;
  }

  async function poll() {
    try {
      const token = await accessTokenNow();
      const res = await fetch(NOW_URL, { headers: { authorization: `Bearer ${token}` } });
      if (res.status === 204) {
        snapshot = idleSnapshot(last);
      } else if (!res.ok) {
        throw new Error(`spotify now-playing: ${res.status} ${await res.text()}`);
      } else {
        snapshot = normalize(await res.json());
        // shortcut: last track is in memory only, so a restart while idle shows nothing until the next play.
        if (snapshot.track) last = snapshot;
      }
      lastError = null;
    } catch (e) {
      lastError = String(e?.message ?? e);
      console.error(new Date().toISOString(), lastError);
    } finally {
      setTimeout(poll, POLL_MS);
    }
  }

  function cors(req, res) {
    const origin = req.headers.origin;
    const list = allowOrigin.split(",").map((s) => s.trim());
    if (list.includes("*")) {
      res.setHeader("access-control-allow-origin", "*");
    } else if (origin && list.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "origin");
    }
  }

  function json(res, code, body) {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  }

  const server = http.createServer((req, res) => {
    cors(req, res);
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/health") return json(res, 200, { ok: !lastError, error: lastError });
    if (url.pathname === "/now-playing") {
      res.setHeader("cache-control", "public, max-age=10");
      return json(res, 200, snapshot);
    }
    res.writeHead(404).end();
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`now-playing listening on :${port}, allowed origin: ${allowOrigin}`);
    poll();
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) start();
