# Build the frontend and bundle the Express server.
FROM node:24-alpine AS build

WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

# Minimal production runtime.
FROM node:24-alpine AS runtime

ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/public ./public
COPY --from=build /app/index.html ./

VOLUME ["/app/data"]
EXPOSE 3000

# package.json builds dist/server.cjs; do not execute the TypeScript source.
CMD ["node", "dist/server.cjs"]
