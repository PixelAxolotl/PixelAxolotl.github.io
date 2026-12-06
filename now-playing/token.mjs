// One-time helper: prints a refresh token for server.mjs. Runs on your PC, not the server.
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.env.PORT ?? 8888);
const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = "user-read-currently-playing user-read-playback-state";
const state = crypto.randomBytes(16).toString("hex");

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET first.");
  process.exit(1);
}

const auth = new URL("https://accounts.spotify.com/authorize");
auth.search = new URLSearchParams({
  client_id: CLIENT_ID,
  response_type: "code",
  redirect_uri: REDIRECT,
  scope: SCOPES,
  state,
}).toString();

console.log(`\nRedirect URI (must be registered exactly in the Spotify dashboard):\n  ${REDIRECT}\n`);
console.log(`Open this URL and approve access:\n\n${auth}\n`);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/callback") return res.writeHead(404).end();
  if (url.searchParams.get("state") !== state) return res.writeHead(400).end("state mismatch");

  const error = url.searchParams.get("error");
  if (error) {
    res.writeHead(400).end(`Spotify returned: ${error}`);
    console.error(`\nSpotify returned: ${error}`);
    return server.close();
  }

  const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: url.searchParams.get("code"),
      redirect_uri: REDIRECT,
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    res.writeHead(502).end("Token exchange failed, see terminal.");
    console.error(`\nToken exchange failed: ${tokenRes.status} ${body}`);
    return server.close();
  }

  const j = await tokenRes.json();
  res.writeHead(200, { "content-type": "text/plain" }).end("Done. Close this tab and return to the terminal.");
  console.log(`\nPut this in the server env:\n\nSPOTIFY_REFRESH_TOKEN=${j.refresh_token}\n`);
  server.close();
});

server.listen(PORT, "127.0.0.1", () => console.log(`Waiting for the redirect on ${REDIRECT} ...`));
