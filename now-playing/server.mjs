import http from "node:http";
import { pathToFileURL } from "node:url";

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const NOW_URL = "https://api.spotify.com/v1/me/player/currently-playing";
const POLL_MS = 15_000;
const GITHUB_POLL_MS = 300_000;

// Maps a currently-playing response to what the site renders.
export function normalize(j) {
  const it = j?.item;
  if (!it) return { playing: false, fetchedAt: Date.now() };
  const images = it.album?.images ?? it.images ?? [];
  // Prefer the 300px variant: sharp enough for the card, much smaller than 640.
  const small = [...images].reverse().find((i) => (i.width ?? 0) >= 160);
  const image = (small ?? images[0])?.url ?? null;
  return {
    playing: Boolean(j.is_playing),
    progressMs: j.progress_ms ?? 0,
    fetchedAt: Date.now(),
    track: {
      id: it.id ?? null,
      name: it.name ?? "",
      artists: it.artists?.map((a) => a.name) ?? (it.show ? [it.show.name] : []),
      album: it.album?.name ?? it.show?.name ?? null,
      image,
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

// SVG card for README embeds. Album art is inlined because GitHub's image proxy
// blocks external images inside an SVG.
export function renderSvg(s, art = "") {
  const t = s?.track;
  const stale = Boolean(s?.stale);
  const playing = Boolean(s?.playing);
  const label = stale ? "LAST PLAYED" : playing ? "NOW PLAYING" : t ? "PAUSED" : "IDLE";
  const hasArt = Boolean(art);
  const x = hasArt ? 120 : 20;
  const title = clip(t ? t.name : "Sleeping...", hasArt ? 26 : 34);
  const artist = clip(t ? (t.artists ?? []).join(", ") : "Nothing playing right now", hasArt ? 38 : 44);
  const dot = playing ? "#bf6060" : stale || !t ? "#d9a3a3" : "#cf8b8b";
  const aria = escapeXml(t ? `${label.toLowerCase()}: ${title} by ${artist}` : "Nothing playing right now");
  const artTag = hasArt
    ? `
    <defs><clipPath id="artClip"><rect x="16" y="16" width="86" height="86" rx="12"/></clipPath></defs>
    <image href="${escapeXml(art)}" x="16" y="16" width="86" height="86" preserveAspectRatio="xMidYMid slice" clip-path="url(#artClip)"/>`
    : "";
  const note = stale
    ? `
    <text x="${x}" y="101" font-size="10.5" fill="#8a4b4b">Not playing right now</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="118" viewBox="0 0 480 118" role="img" aria-label="${aria}">
  <rect x="1" y="1" width="478" height="116" rx="16" fill="#fff5f5" stroke="#ffd1d1" stroke-width="2"/>${artTag}
  <g font-family="Nunito, 'Segoe UI', system-ui, sans-serif">
    <circle cx="${hasArt ? 120 : 23}" cy="27" r="3.5" fill="${dot}"/>
    <text x="${hasArt ? 130 : 33}" y="31" font-size="10" font-weight="800" letter-spacing="1.6" fill="#8a4b4b">${label}</text>
    <text x="${x}" y="57" font-size="18" font-weight="800" fill="#5b2323">${escapeXml(title)}</text>
    <text x="${x}" y="77" font-size="12.5" fill="#7a4444">${escapeXml(artist)}</text>${note}
  </g>
</svg>`;
}

// Latest public GitHub activity, rendered as the same style of card.
function shortRepo(e) {
  return ((e?.repo?.name ?? "GitHub").split("/").pop() || "GitHub");
}

export function ago(iso, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return `${Math.floor(s / 604800)}w ago`;
}

export function latestEvent(list) {
  return [...(Array.isArray(list) ? list : [])]
    .sort((a, b) => Date.parse(b?.created_at) - Date.parse(a?.created_at))[0] ?? null;
}

export function describeEvent(e) {
  const title = shortRepo(e);
  const p = e?.payload ?? {};
  switch (e?.type) {
    case "PushEvent": {
      const n = p.size ?? p.commits?.length ?? 0;
      const msg = (p.commits?.[0]?.message ?? "").split("\n")[0].trim();
      const branch = p.ref?.replace(/^refs\/heads\//, "");
      const what = n ? `Pushed ${n} commit${n === 1 ? "" : "s"}` : branch ? `Pushed to ${branch}` : "Pushed to repository";
      return { title, detail: msg ? `${what} · ${msg}` : what };
    }
    case "PullRequestEvent": {
      const pr = p.pull_request ?? {};
      const action = p.action === "closed" && pr.merged_at ? "Merged" : p.action === "opened" ? "Opened" : p.action === "closed" ? "Closed" : "Updated";
      return { title, detail: `${action} PR #${pr.number ?? "?"}${pr.title ? ` · ${pr.title}` : ""}` };
    }
    case "IssuesEvent": {
      const issue = p.issue ?? {};
      const action = p.action ? p.action[0].toUpperCase() + p.action.slice(1) : "Updated";
      return { title, detail: `${action} issue #${issue.number ?? "?"}${issue.title ? ` · ${issue.title}` : ""}` };
    }
    case "IssueCommentEvent": {
      const issue = p.issue ?? {};
      return { title, detail: `Commented on #${issue.number ?? "?"}${issue.title ? ` · ${issue.title}` : ""}` };
    }
    case "CreateEvent":
      return { title, detail: `Created ${p.ref_type ?? "ref"}${p.ref ? ` ${p.ref}` : ""}` };
    case "DeleteEvent":
      return { title, detail: `Deleted ${p.ref_type ?? "ref"}${p.ref ? ` ${p.ref}` : ""}` };
    case "WatchEvent":
      return { title, detail: "Starred repository" };
    case "ForkEvent":
      return { title, detail: "Forked repository" };
    case "ReleaseEvent":
      return { title, detail: `Released ${p.release?.tag_name ?? "a release"}` };
    case "PublicEvent":
      return { title, detail: "Made repository public" };
    default:
      return { title, detail: (e?.type ?? "Activity").replace(/Event$/, "") };
  }
}

export function renderGithubSvg(e, user = "PixelAxolotl") {
  const has = Boolean(e);
  const { title, detail } = has ? describeEvent(e) : { title: "No public activity yet", detail: "Check back later" };
  const when = has && e.created_at ? ago(e.created_at) : "";
  const handle = e?.actor?.login ?? user;
  const aria = escapeXml(has ? `latest activity: ${detail} in ${title}` : "No public GitHub activity");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="118" viewBox="0 0 480 118" role="img" aria-label="${aria}">
  <rect x="1" y="1" width="478" height="116" rx="16" fill="#fff5f5" stroke="#ffd1d1" stroke-width="2"/>
  <g font-family="Nunito, 'Segoe UI', system-ui, sans-serif">
    <circle cx="23" cy="27" r="3.5" fill="${has ? "#bf6060" : "#d9a3a3"}"/>
    <text x="33" y="31" font-size="10" font-weight="800" letter-spacing="1.6" fill="#8a4b4b">LATEST ACTIVITY</text>${when ? `
    <text x="460" y="31" font-size="10.5" font-weight="700" text-anchor="end" fill="#8a4b4b">${escapeXml(when)}</text>` : ""}
    <text x="20" y="57" font-size="18" font-weight="800" fill="#5b2323">${escapeXml(clip(title, 34))}</text>
    <text x="20" y="77" font-size="12.5" fill="#7a4444">${escapeXml(clip(detail, 50))}</text>
    <text x="20" y="101" font-size="10.5" fill="#8a4b4b">github.com/${escapeXml(handle)}</text>
  </g>
</svg>`;
}

// Cache album art as data URIs. Bounded because one user only needs the current
// and previous track.
const ART_MAX_BYTES = 500_000;
const artCache = new Map();

async function albumArt(url) {
  if (!url) return "";
  if (artCache.has(url)) return artCache.get(url);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return "";
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > ART_MAX_BYTES) return "";
    const data = `data:${type};base64,${buf.toString("base64")}`;
    artCache.set(url, data);
    if (artCache.size > 8) artCache.delete(artCache.keys().next().value);
    return data;
  } catch {
    return "";
  }
}

function start() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const initialRefresh = process.env.SPOTIFY_REFRESH_TOKEN;
  const port = Number(process.env.PORT ?? 8888);
  const allowOrigin = process.env.ALLOW_ORIGIN ?? "https://pixel.runs-on.dev,http://pixel.runs-on.dev,https://pixelaxolotl.github.io";
  const githubUser = process.env.GITHUB_USER ?? "PixelAxolotl";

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
  let githubEvent = null;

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
        // Warm the SVG art cache so the next README fetch is instant.
        if (snapshot.track?.image) albumArt(snapshot.track.image);
      }
      lastError = null;
    } catch (e) {
      lastError = String(e?.message ?? e);
      console.error(new Date().toISOString(), lastError);
    } finally {
      setTimeout(poll, POLL_MS);
    }
  }

  async function pollGithub() {
    try {
      const headers = { accept: "application/vnd.github+json", "user-agent": "pixelaxolotl-now-playing" };
      if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(githubUser)}/events/public?per_page=10`, { headers });
      if (!res.ok) throw new Error(`github events: ${res.status} ${await res.text()}`);
      const list = await res.json();
      githubEvent = latestEvent(list);
    } catch (e) {
      // Keep the previous event if GitHub is rate limited or unreachable.
      console.error(new Date().toISOString(), String(e?.message ?? e));
    } finally {
      setTimeout(pollGithub, GITHUB_POLL_MS);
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

  const server = http.createServer(async (req, res) => {
    cors(req, res);
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/health") return json(res, 200, { ok: !lastError, error: lastError });
    if (url.pathname === "/now-playing") {
      res.setHeader("cache-control", "public, max-age=10");
      return json(res, 200, snapshot);
    }
    if (url.pathname === "/now-playing.svg") {
      const art = await albumArt(snapshot.track?.image);
      res.writeHead(200, { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=30" });
      return res.end(renderSvg(snapshot, art));
    }
    if (url.pathname === "/github.svg") {
      res.writeHead(200, { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=60" });
      return res.end(renderGithubSvg(githubEvent, githubUser));
    }
    res.writeHead(404).end();
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`now-playing listening on :${port}, allowed origin: ${allowOrigin}`);
    poll();
    pollGithub();
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) start();
