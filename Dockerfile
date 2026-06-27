# Token Burn Dashboard — production Docker image
#
# Build:  docker build -t token-burn-dashboard .
# Run:    docker run -p 3000:3000 token-burn-dashboard
#
# To serve a live data file without rebuilding:
#   docker run -p 3000:3000 \
#     -v $(pwd)/data/daily-burn.sample.json:/app/data/daily-burn.sample.json:ro \
#     token-burn-dashboard
#
# PRIVACY: only data/daily-burn.sample.json (the scrubbed file) is copied into
# the image.  Raw logs, exports, manual.json, and daily-burn.local.json are
# excluded by .dockerignore.

# ── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ── Stage 2: runtime ────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Next.js standalone output bundles everything needed to run.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000
CMD ["node", "server.js"]
