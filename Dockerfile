# shark-shorts-studio engine + web app as one server. The phone/desktop app connects to it from anywhere.
#   docker run -d -p 8787:8787 -v studio:/data -e STUDIO_TOKEN=<long-random> ghcr.io/corestreamng/shark-shorts-studio
# See docs/SERVER.md (HTTPS, Claude login, updates).
FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg chromium python3 python3-venv ca-certificates git fonts-noto-color-emoji tini \
  && rm -rf /var/lib/apt/lists/*

ENV SHARK_SHORTS_STUDIO_DATA=/opt/studio-data \
    EXPLAINER_ROOT=/opt/explainer-video \
    HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium \
    CHROME_BIN=/usr/bin/chromium \
    HYPERFRAMES_NO_TELEMETRY=1 \
    PORT=8787 \
    STUDIO_IN_CONTAINER=1

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Claude Code CLI: the default script writer (log in once: docker exec -it <name> claude). Set WITH_CLAUDE=0 to skip.
ARG WITH_CLAUDE=1
RUN if [ "$WITH_CLAUDE" = "1" ]; then npm install -g @anthropic-ai/claude-code --no-audit --no-fund; fi

COPY . .
# Voice model (Kokoro, Apache-2.0) and the web app (prebuilt from the release if app/build/web isn't in the build context).
ARG VOICE_SIZE=--small
RUN npm run setup -- --voice kokoro $VOICE_SIZE --app auto \
  && mkdir -p /data && chown -R node:node /app /opt/studio-data /opt/explainer-video /data

USER node
ENV HOME=/data/home
VOLUME /data
EXPOSE 8787
ENTRYPOINT ["/usr/bin/tini", "--", "/app/docker/entrypoint.sh"]
CMD ["node", "src/server.ts", "--lan"]
