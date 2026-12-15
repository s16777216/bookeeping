# syntax=docker/dockerfile:1.7
FROM node:24-alpine3.24@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1 AS builder

# build context 為 repo 根目錄（npm workspaces 共用根目錄 lockfile）
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/web/package.json packages/web/
COPY packages/server/package.json packages/server/
RUN npm ci --workspace=packages/server

WORKDIR /app/packages/server
COPY packages/server/tsconfig.json ./
COPY packages/server/src ./src
RUN npm run build

FROM node:24-alpine3.24@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1

ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/web/package.json packages/web/
COPY packages/server/package.json packages/server/
RUN npm ci --omit=dev --workspace=packages/server && npm cache clean --force
COPY --from=builder /app/packages/server/dist ./packages/server/dist

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/internal/health',{headers:{'X-Webhook-Secret':process.env.INTERNAL_SECRET}}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

WORKDIR /app/packages/server
CMD ["node", "dist/main.js"]
