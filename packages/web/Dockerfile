# syntax=docker/dockerfile:1.7
FROM node:24-alpine3.24@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1 AS builder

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
RUN npm run build

FROM nginx:1.30.8-alpine3.24@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3

COPY packages/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/packages/web/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \
  CMD wget --quiet --spider http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
