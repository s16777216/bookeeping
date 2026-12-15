## 1. Hono 內網服務
- [x] 1.1 建立 `packages/server/`（package.json、tsconfig、`src/app.ts`、`src/main.ts`），提供 `/internal/health`、需登入的 `/internal/me` 與密鑰驗證 middleware
- [x] 1.2 建立 `packages/server/Dockerfile`（Node 24 Alpine 多階段，固定 digest）與 `.dockerignore`

## 2. PocketBase
- [x] 2.1 建立 `packages/pocketbase/Dockerfile`（固定版本 + SHA256 驗證 + 非 root + volume）與 entrypoint（superuser upsert）
- [x] 2.2 建立 `pb_hooks/oauth.pb.js`（env 注入 Google OAuth、停用密碼登入）
- [x] 2.3 建立 `pb_hooks/proxy.pb.js`（`/api/custom/{path...}` 轉接 Hono）

## 3. 部署與代理
- [x] 3.1 更新 `compose.yml`：新增 `pocketbase`、`hono`，Hono 不發布 port、不加入 tunnel network
- [x] 3.2 更新 `nginx.conf`：白名單代理 `/api/*`，Realtime 關閉 buffering
- [x] 3.3 更新 `.env.example`、`.gitignore`、`dependabot.yml`
- [x] 3.4 CI 加入 `server` 的 build 驗證

## 4. 前端
- [x] 4.1 安裝 `pocketbase`，建立 `packages/web/src/lib/pocketbase.ts` 與 `useAuth` composable
- [x] 4.2 建立 `AccountSheet.vue`，Header 右上角加入口，`App.vue` 掛載
- [x] 4.3 `vite.config.ts` 加入 dev proxy 與 `navigateFallbackDenylist`

## 5. 驗證
- [x] 5.1 `npm run build` 與 `server` build 通過
- [x] 5.2 本機 docker compose 啟動，驗證 health 鏈路、密鑰 403／401、管理後台不可達
- [ ] 5.3 以 Google 實際登入／登出（需人工提供 OAuth client），含 iOS PWA 彈窗驗證
