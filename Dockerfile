# ── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:24-alpine AS build

WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

# ── Stage 2: production image ────────────────────────────────────────────────
FROM node:24-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app

# Only production dependencies
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

# Built frontend + server source (ts-node not needed — vite build emits server bundle)
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/public ./public
COPY --from=build /app/index.html ./
COPY --from=build /app/vite.config.ts ./

# Persist SQLite database outside the container via volume
VOLUME ["/app/data"]

EXPOSE 3000

# Node 24 can run TypeScript via --experimental-strip-types if server isn't pre-compiled.
# If your start script compiles first, replace with: CMD ["node", "dist/server.js"]
CMD ["node", "--experimental-strip-types", "server.ts"]
