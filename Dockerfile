FROM oven/bun:1.3.5 AS bun
FROM node:22-bookworm-slim AS studio
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ARG VITE_ENABLE_EDGE_RUNNER=false
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY} VITE_ENABLE_EDGE_RUNNER=${VITE_ENABLE_EDGE_RUNNER}
RUN bun run build && mkdir -p /app/data && chown -R node:node /app/data
ENV NODE_ENV=production STUDIO_BIND_HOST=0.0.0.0 STUDIO_DATA_DIR=/app/data PORT=3000
USER node
EXPOSE 3000
VOLUME ["/app/data"]
CMD ["./node_modules/.bin/tsx", "server.ts"]
