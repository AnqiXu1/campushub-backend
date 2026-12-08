# syntax=docker/dockerfile:1

# ---- Build stage: install all dependencies and compile TypeScript into dist/ ----
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
# Lifecycle scripts are skipped: nothing at build time needs them.
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- Runtime stage: production dependencies and compiled output only ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/dist ./dist

# No secrets are baked into the image. MONGO_URI and JWT_SECRET are injected at
# run time (docker-compose.yml, or `docker run -e ...` / the hosting platform).
EXPOSE 3000

# Drop root: the official image ships an unprivileged "node" user.
USER node

# /api/v1/health answers 200 even while MongoDB is down, so this checks the process only.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/v1/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
