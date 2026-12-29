# The hosted service as containers. Two images from one file:
#   web        website, API, admin, database upkeep. Holds the secrets, runs no AI-written code.
#   renderer   makes the videos. Holds no secrets and gets no internet (see compose.yml).
#   docker build -f saas/docker/Dockerfile --target web --build-arg SAAS_URL=https://your-domain .

FROM node:24-bookworm-slim AS engine
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates git procps tini fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/*
ENV SHARK_SHORTS_STUDIO_DATA=/opt/studio-data EXPLAINER_ROOT=/opt/explainer-video HYPERFRAMES_NO_TELEMETRY=1 STUDIO_IN_CONTAINER=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY THIRD_PARTY_NOTICES.md ./
COPY config/studio.json config/
COPY formats formats
COPY styles styles
COPY branding branding
COPY app/assets app/assets
COPY scripts scripts
COPY src src
# The free voice and the extra looks are part of the image, so a container never downloads anything.
RUN npm run setup -- --voice kokoro --small --app skip && npm run explainer:setup && mkdir -p /opt/explainer-video/.shark \
  && node -e "import('./src/providers/tts.ts').then(m => { const n = m.kokoroVoices().length; console.log('kokoro voices cached:', n); if (!n) process.exit(1); })"

FROM engine AS renderer
RUN apt-get update && apt-get install -y --no-install-recommends chromium && rm -rf /var/lib/apt/lists/*
ENV CHROME_PATH=/usr/bin/chromium WORK_DIR=/work ENGINE_UID=1000
# Starts as root only to hand each job to user 1000 and to clean up after it.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "src/saas/worker.ts"]

FROM debian:bookworm-slim AS webapp
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git unzip xz-utils && rm -rf /var/lib/apt/lists/*
COPY . /src
ARG SAAS_URL
# release:vps builds the web app beforehand. When Coolify builds straight from the repository it is built here.
RUN set -e; cd /src; if [ ! -f saas/public/app/index.html ]; then \
      [ -n "$SAAS_URL" ] || { echo "Set the build argument SAAS_URL to https://your-domain"; exit 1; }; \
      git clone -q --depth 1 -b 3.41.6 https://github.com/flutter/flutter /flutter; export PATH="/flutter/bin:$PATH"; git config --global --add safe.directory '*'; \
      bash scripts/build-saas.sh "$SAAS_URL" web; fi

FROM engine AS web
RUN apt-get update && apt-get install -y --no-install-recommends apache2 libapache2-mod-php8.2 php8.2-cli php8.2-mysql php8.2-curl php8.2-mbstring composer unzip curl gosu \
  && rm -rf /var/lib/apt/lists/* && a2enmod rewrite remoteip headers && a2dissite 000-default
COPY saas saas
COPY --from=webapp /src/saas/public/app saas/public/app
RUN cd saas && composer install --no-dev --no-interaction --quiet && rm -rf tests
COPY saas/docker/apache.conf /etc/apache2/sites-enabled/studio.conf
COPY saas/docker/php.ini /etc/php/8.2/apache2/conf.d/90-studio.ini
COPY saas/docker/php.ini /etc/php/8.2/cli/conf.d/90-studio.ini
ENV HOSTING_PROFILE=vps ENGINE_DIR=/app STORAGE_PATH=/data NODE_BIN=/usr/local/bin/node
VOLUME /data
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD curl -fsS http://127.0.0.1/health || exit 1
ENTRYPOINT ["/usr/bin/tini", "--", "bash", "/app/saas/docker/entrypoint.sh"]
CMD ["web"]
