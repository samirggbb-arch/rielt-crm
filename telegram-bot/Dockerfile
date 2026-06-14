FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY . .

# INFRA-BOT-CI-CD-HARDENING-1 — build provenance. CI passes these; they are surfaced in
# /health (gitSha/buildTime/imageVersion) + startup logs so stale-bot drift is observable.
# Non-sensitive build identifiers only — no secrets.
ARG GIT_SHA=unknown
ARG BUILD_TIME=unknown
ARG IMAGE_VERSION=unknown
ENV GIT_SHA=$GIT_SHA
ENV BUILD_TIME=$BUILD_TIME
ENV IMAGE_VERSION=$IMAGE_VERSION

LABEL org.opencontainers.image.title="comisio-telegram-bot" \
      org.opencontainers.image.revision="$GIT_SHA" \
      org.opencontainers.image.version="$IMAGE_VERSION" \
      com.comisio.role="telegram-bot" \
      com.comisio.service="telegram-bot"
# Per-runtime labels (environment, botUsername) are NOT build-time — set them at recreate:
#   docker run --label com.comisio.environment=prod --label com.comisio.botUsername=Comisio_bot ...

CMD ["npm", "start"]
