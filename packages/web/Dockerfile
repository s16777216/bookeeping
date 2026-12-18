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
RUN npm ci --workspace=packages/web

WORKDIR /app/packages/web
COPY packages/web/index.html packages/web/tsconfig.json packages/web/vite.config.ts ./
COPY packages/web/public ./public
COPY packages/web/src ./src
COPY --from=version /version.txt /tmp/version.txt
RUN GIT_SHA="$(cat /tmp/version.txt)" npm run build

FROM nginx:1.30.5-alpine3.24@sha256:bf3201ab56f23e5954646379c775d511fc466e9f11376d9725361064ad07ed35

COPY packages/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/packages/web/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \
  CMD wget --quiet --spider http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
