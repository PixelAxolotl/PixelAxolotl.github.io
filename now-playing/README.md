# Self-hosted now-playing

Polls your Spotify account and serves `GET /now-playing` as JSON. One Node process, no dependencies.

## 1. Spotify app

1. In `developer.spotify.com`, create the app and add this redirect URI exactly:
   `http://127.0.0.1:8888/callback`
2. Tick only **Web API**, accept the terms, save.
3. Copy the client ID and client secret.

## 2. Get a refresh token (once, on your PC)

Create `now-playing/.env` (gitignored) with:

```
SPOTIFY_CLIENT_ID=...
SPOTIFY_CLIENT_SECRET=...
```

Then, from the repo root:

```bash
node --env-file=now-playing/.env now-playing/token.mjs
```

Open the printed URL, approve, and append the printed `SPOTIFY_REFRESH_TOKEN=...` to the same file. Add `PORT=8888` and `ALLOW_ORIGIN=https://pixel.runs-on.dev,http://pixel.runs-on.dev,https://pixelaxolotl.github.io`, so the file is exactly what the server needs.

On PowerShell the same works. In cmd.exe, `$env:...` does not, so the env file is the portable route.

## 3. Run it on the server (CasaOS)

```powershell
ssh root@192.168.100.87 "mkdir -p /DATA/AppData/now-playing"
scp now-playing\server.mjs now-playing\compose.yaml now-playing\.env root@192.168.100.87:/DATA/AppData/now-playing/
```

On the server, lock the file down:

```bash
chmod 600 /DATA/AppData/now-playing/.env
docker compose -f /DATA/AppData/now-playing/compose.yaml up -d
```

In CasaOS: App Store, Custom Install, paste `compose.yaml`. The app publishes on `127.0.0.1:89` only, and listens on 8888 inside the container. Use either the CLI or CasaOS, not both.

## 4. Tailscale Funnel

In the Tailscale admin console enable **MagicDNS** and **HTTPS certificates**.

Host install:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
tailscale up
tailscale funnel --bg 89
```

Or as a CasaOS container, using host networking so Funnel can reach the app on `127.0.0.1:89`:

```yaml
name: tailscale
services:
  tailscale:
    image: tailscale/tailscale:latest
    container_name: tailscale
    network_mode: host
    restart: unless-stopped
    cap_add:
      - NET_ADMIN
      - NET_RAW
    devices:
      - /dev/net/tun:/dev/net/tun
    volumes:
      - /DATA/AppData/tailscale:/var/lib/tailscale
    environment:
      TS_AUTHKEY: "tskey-auth-REPLACE_ME"
      TS_STATE_DIR: /var/lib/tailscale
      TS_HOSTNAME: pixelaxolotl
      TS_USERSPACE: "false"
```

Generate an auth key in the admin console under Settings, Keys, and paste it in place of `tskey-auth-REPLACE_ME`. The key is used once, so keeping it in the compose file is harmless after the node registers.

```bash
docker exec tailscale tailscale funnel --bg 89
```

It prints `https://<node>.<tailnet>.ts.net`. The state volume keeps the node auth and the funnel setting across restarts, so nothing needs re-running after a reboot. That hostname survives IP changes. Turn it off with `tailscale funnel --bg off`. If it complains about permissions, add the `funnel` node attribute in the tailnet ACL policy.

## 5. Verify

```bash
curl -s http://127.0.0.1:89/health
curl -s http://127.0.0.1:89/now-playing
curl -s https://<node>.<tailnet>.ts.net/now-playing
```

## 6. Site

Replace the Discord `<img>` in `index.html` with a fetch of `https://<node>.<tailnet>.ts.net/now-playing`, then render `track.name`, `track.artists`, `track.image`, and a bar from `progressMs / track.durationMs`. When `playing` is false, show the sleeping state.

## 7. README badge

`GET /now-playing.svg` returns a 480x118 SVG card for a GitHub profile README:

```markdown
[![Now playing](https://<node>.<tailnet>.ts.net/now-playing.svg)](https://pixel.runs-on.dev)
```

GitHub fetches external images through its camo proxy, which caches them. Expect a few minutes of lag, not the site's 15 s. The card is a still image, so it has no progress bar.

## 8. Latest activity card

`GET /github.svg` returns a 480x118 card with the latest public GitHub event. It polls every 5 minutes.

```markdown
[![Latest activity](https://<node>.<tailnet>.ts.net/github.svg)](https://github.com/<user>)
```

Set `GITHUB_USER` to change the account (default `PixelAxolotl`). `GITHUB_TOKEN` is optional and raises the API rate limit.

## Notes

- Spotify has no push. The server polls every 15 s, plus `Cache-Control: max-age=10`, so expect up to 25 s of lag.
- `ALLOW_ORIGIN` must be the exact origin of the page that fetches it, or the browser blocks the response. This repo's CNAME is `pixel.runs-on.dev`, so the list carries both schemes plus the github.io fallback.
- Tests: `node --test now-playing/server.test.mjs`
