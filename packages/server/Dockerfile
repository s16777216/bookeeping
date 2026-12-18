# syntax=docker/dockerfile:1.7
# 解析 HEAD SHA；整個 context 只用在這個丟棄的階段，沒有 .git 也不會失敗
FROM node:24-alpine3.24@sha256:0a86784c21bbebb1d901d01fcfb06659da580c0d7e81a712d93e4fa2fb3a89f0 AS version
COPY . /ctx
RUN node /ctx/scripts/git-sha.mjs /ctx > /version.txt

FROM node:24-alpine3.24@sha256:0a86784c21bbebb1d901d01fcfb06659da580c0d7e81a712d93e4fa2fb3a89f0 AS builder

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
# 後端是執行時才讀，跟著 dist 一起帶進執行映像
COPY --from=version /version.txt ./dist/version.txt

FROM node:24-alpine3.24@sha256:0a86784c21bbebb1d901d01fcfb06659da580c0d7e81a712d93e4fa2fb3a89f0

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
