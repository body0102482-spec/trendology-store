# Trendology store + admin — standalone image for the owner's Hostinger VPS,
# deployed through Dokploy as its OWN new project (see deploy/README.md).
# Build context is the repository root; the Muse artifact files
# (space.json, app.db, server/, drizzle/) are excluded via .dockerignore
# and never enter the image.
FROM oven/bun:1

WORKDIR /app

# Public dependencies only (deploy/package.json) — no Muse SDK.
COPY deploy/package.json ./package.json
RUN bun install

# Client source (same React app as the Muse artifact) + standalone deploy code.
COPY client/src ./client-src
COPY deploy ./deploy

# Bundle the client into deploy/dist (swaps in the standalone api/main shims).
RUN bun deploy/build-client.ts && rm -rf deploy/.build-client client-src

ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/trendology.db

# SQLite lives on a volume so products/orders/admin survive redeploys.
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3000/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["bun", "deploy/server.ts"]
