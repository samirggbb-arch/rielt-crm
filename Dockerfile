# ── Stage 1: Build frontend ───────────────────────────────────────────────────
FROM node:20-alpine AS frontend-builder
WORKDIR /app

# Copy root workspace lockfile + all workspace package.json files
COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/package.json
COPY backend/package.json ./backend/package.json
COPY telegram-bot/package.json ./telegram-bot/package.json

RUN npm ci --ignore-scripts

COPY frontend/ ./frontend/

ARG VITE_API_URL=/api
ARG VITE_ENABLE_FOUNDER_LAB=false
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_ENABLE_FOUNDER_LAB=$VITE_ENABLE_FOUNDER_LAB

RUN npm run build --workspace=frontend

# ── Stage 2: Build backend ────────────────────────────────────────────────────
FROM node:20-alpine AS backend-builder
WORKDIR /app/backend

COPY backend/package*.json ./
RUN npm install

COPY backend/ ./
RUN npx prisma generate
RUN npm run build

# ── Stage 3: Production image ─────────────────────────────────────────────────
FROM node:20-slim
RUN apt-get update -y && apt-get install -y openssl curl sed && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Backend runtime
COPY --from=backend-builder /app/backend/dist      ./backend/dist
COPY --from=backend-builder /app/backend/node_modules ./backend/node_modules
COPY --from=backend-builder /app/backend/package.json  ./backend/package.json
COPY --from=backend-builder /app/backend/prisma    ./backend/prisma

# Frontend static files served by the backend
COPY --from=frontend-builder /app/frontend/dist    ./frontend/dist

# Runtime env injection entrypoint
COPY frontend/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

ENV NODE_ENV=production
ENV PORT=5001
ENV HOST=0.0.0.0

EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD curl -f http://localhost:5001/api/health || exit 1

# Entrypoint patches index.html with runtime env vars, then runs the server
ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["sh", "-c", "node /app/backend/node_modules/.bin/prisma migrate deploy --schema=/app/backend/prisma/schema.prisma && node /app/backend/dist/src/app.js"]
