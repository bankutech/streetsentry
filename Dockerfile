# Multi-Stage Production Dockerfile for StreetSentry
# Stage 1: Build Frontend Assets & Compile TypeScript
FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm install --legacy-peer-deps

COPY . .
RUN npm run lint
RUN npm run build
RUN npx tsx scripts/run_tests.ts

# Stage 2: Minimal Production Runner
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Security: Run as non-root user
USER node

COPY --chown=node:node package*.json ./
RUN npm install --only=production --legacy-peer-deps

COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node --from=builder /app/src/assets ./dist/src/assets
COPY --chown=node:node server.ts ./
COPY --chown=node:node src ./src
COPY --chown=node:node data ./data
COPY --chown=node:node infrastructure ./infrastructure

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

CMD ["npx", "tsx", "server.ts"]
