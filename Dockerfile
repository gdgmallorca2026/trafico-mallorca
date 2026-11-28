FROM node:20-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci
COPY . .
# The browser key is baked into the bundle at build time:
#   docker build --build-arg VITE_GOOGLE_MAPS_KEY=... .
# GOOGLE_SERVER_KEY is passed at runtime (docker run -e GOOGLE_SERVER_KEY=...).
ARG VITE_GOOGLE_MAPS_KEY
ARG VITE_GOOGLE_MAP_ID
RUN npm run build && npm prune --omit=dev

FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3001 DB_PATH=/data/app.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/core ./core
COPY --from=build /app/shared ./shared
COPY --from=build /app/package.json ./
VOLUME /data
EXPOSE 3001
CMD ["npx", "tsx", "server/index.ts"]
