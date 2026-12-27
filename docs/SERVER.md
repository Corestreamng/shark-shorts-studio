# Run your own studio as a server (use the phone from anywhere)

This is the self-hosted studio, for you and people you trust. To run the service with customer accounts, see [RELEASE-VPS.md](RELEASE-VPS.md).

The Docker image is the whole engine: the script writer (Claude Code CLI), the Kokoro voice, the renderer, ffmpeg and the web app.
Run it on any always-on machine: a home PC or mini PC (Linux/Windows/macOS with Docker), a Raspberry Pi 5 / ARM board (arm64 image), or a VPS.
The phone app or any browser connects to it. Output is identical to the desktop CLI.

## Start

```bash
docker run -d --name studio --restart unless-stopped \
  -p 8787:8787 -v studio:/data \
  -e STUDIO_TOKEN="$(openssl rand -base64 24)" \
  ghcr.io/corestreamng/shark-shorts-studio:latest
docker logs studio            # shows the link with the token
```

Everything you create (projects, settings, keys, the Claude login) lives on the `studio` volume, so updating keeps it:

```bash
docker pull ghcr.io/corestreamng/shark-shorts-studio:latest && docker rm -f studio && <the docker run above, with the same STUDIO_TOKEN>
```

## Connect the script writer

- **Claude plan (recommended):** `docker exec -it studio claude`, then log in once. The login is kept on the volume.
- **API key instead:** in the app, Settings → AI → add an Anthropic, Gemini or OpenAI key.

## Reach it from your phone

| Where the server is | How the phone reaches it |
|---|---|
| Same Wi-Fi | `http://<server-lan-ip>:8787/?token=…` |
| Anywhere (no open ports) | Install [Tailscale](https://tailscale.com) on the server and the phone, then use `http://<server-tailscale-name>:8787/?token=…` |
| A VPS with a domain | Put HTTPS in front, e.g. [Caddy](https://caddyserver.com): `caddy reverse-proxy --from studio.example.com --to localhost:8787`, then use `https://studio.example.com/?token=…` |

The token is the only lock. Use a long random one, and don't expose port 8787 to the internet without HTTPS: over plain HTTP the token can be read in transit.

## Hardware notes

Rendering and the Kokoro voice run on CPU, so any 4-core machine with 4 GB+ RAM works; a 2-minute explainer takes minutes, not seconds.
Small VPS plans (1 vCPU) work but are slow. GPU engines (local image and video models) are not built yet; see [ROADMAP.md](ROADMAP.md).

## Build the image yourself

```bash
docker build -t shark-shorts-studio .                    # downloads the prebuilt web app from the latest release
docker build --build-arg VOICE_SIZE= -t shark-shorts-studio .   # full-size voice model instead of the half-size one
```

## Links and downloads

API calls send the token in the `Authorization` header. Players, images and browser downloads cannot,
so the app gives them a link signed for one file (`?s=…`, see `src/lib/signed.ts`) that stops working
within a day. A `?token=` on an `/api` address is refused; the `/?token=` pairing address for the
web app still works, and still gives full control, so treat it like a password.

## Video playback in the desktop app

Linux and Windows play video with the `fvp` Flutter plugin. Its decoder (mdk-sdk, pinned by checksum in
`app/linux/CMakeLists.txt` and `app/windows/CMakeLists.txt`) is downloaded at build time and shipped inside
the app. Its licence is free for `fvp` users, commercial apps included.
