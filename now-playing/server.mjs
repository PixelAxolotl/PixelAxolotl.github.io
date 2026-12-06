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

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}

function clip(value, max) {
  const chars = Array.from(String(value));
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : chars.join("");
}

function fmt(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(sec).padStart(2, "0");
}

// SVG card for README embeds. No external assets: GitHub's image proxy cannot load nested images.
export function renderSvg(s) {
  const t = s?.track;
  const stale = Boolean(s?.stale);
  const playing = Boolean(s?.playing);
  const duration = t?.durationMs ?? 0;
  let position = 0;
  if (t && !stale) {
    position = (s.progressMs ?? 0) + (playing && s.fetchedAt ? Math.max(0, Date.now() - s.fetchedAt) : 0);
    if (duration) position = Math.min(position, duration);
  }
  const pct = duration ? Math.max(0, Math.min(100, (position / duration) * 100)) : 0;
  const label = stale ? "LAST PLAYED" : playing ? "NOW PLAYING" : t ? "PAUSED" : "IDLE";
  const title = clip(t ? t.name : "Sleeping...", 34);
  const artist = clip(t ? (t.artists ?? []).join(", ") : "Nothing playing right now", 44);
  const dot = playing ? "#bf6060" : stale || !t ? "#d9a3a3" : "#cf8b8b";
  const aria = escapeXml(t ? `${label.toLowerCase()}: ${title} by ${artist}` : "Nothing playing right now");
  const bar = t && !stale && duration
    ? `
    <rect x="20" y="90" width="440" height="4" rx="2" fill="#ffd1d1"/>
    <rect x="20" y="90" width="${((440 * pct) / 100).toFixed(1)}" height="4" rx="2" fill="#bf6060"/>
    <text x="20" y="111" font-size="10.5" font-weight="700" fill="#7a4444">${fmt(position)}</text>
    <text x="460" y="111" font-size="10.5" font-weight="700" text-anchor="end" fill="#7a4444">${fmt(duration)}</text>`
    : stale
      ? `
    <text x="20" y="101" font-size="10.5" fill="#8a4b4b">Not playing right now</text>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="118" viewBox="0 0 480 118" role="img" aria-label="${aria}">
  <rect x="1" y="1" width="478" height="116" rx="16" fill="#fff5f5" stroke="#ffd1d1" stroke-width="2"/>
  <g font-family="Nunito, 'Segoe UI', system-ui, sans-serif">
    <circle cx="23" cy="27" r="3.5" fill="${dot}"/>
    <text x="33" y="31" font-size="10" font-weight="800" letter-spacing="1.6" fill="#8a4b4b">${label}</text>
    <text x="20" y="57" font-size="18" font-weight="800" fill="#5b2323">${escapeXml(title)}</text>
    <text x="20" y="77" font-size="12.5" fill="#7a4444">${escapeXml(artist)}</text>${bar}
  </g>
</svg>`;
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
    if (url.pathname === "/now-playing.svg") {
      res.writeHead(200, { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=30" });
      return res.end(renderSvg(snapshot));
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
