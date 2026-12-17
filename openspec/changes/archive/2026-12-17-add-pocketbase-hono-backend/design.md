## Architecture

```
瀏覽器 ──► Nginx (bookkeeping) ──► PocketBase ──(pb_hooks /api/custom/*)──► Hono (內網)
                │                       │
                └─ 靜態檔 / SPA          └─ SQLite + volume
```

- 瀏覽器只與同一網域通訊，CSP 的 `connect-src 'self'` 維持不變，不需 CORS。
- Hono 只在 compose 預設網路內可達，不發布 port，且驗證 `X-Webhook-Secret`。

## Decisions

### PocketBase + Hono 分工
PocketBase 處理帳號、OAuth2 與未來的 CRUD／Realtime；Hono 保留給需要 Node／npm 的自訂邏輯。本階段 Hono 無商業邏輯，僅驗證鏈路。權限採「PocketBase 解析身分、Hono 控管權限」：轉接層不擋未登入請求，只傳 `X-User-Id`（未登入為空字串），由 Hono 依路由決定是否需登入。

### Google OAuth 設定由環境變數注入
`packages/pocketbase/pb_hooks/oauth.pb.js` 在 `onBootstrap`（`e.next()` 之後）讀取 `GOOGLE_CLIENT_ID`／`GOOGLE_CLIENT_SECRET`，覆寫 `users` collection 的 `oauth2` 設定並停用密碼登入；若變數缺少則關閉 OAuth2。設定不依賴管理後台，容器重建後仍一致。

### Nginx 白名單，不對外開管理後台
只代理 `/api/oauth2-redirect`、`/api/realtime`、`/api/health`、`/api/files/`、`/api/custom/`，以及 `users` 的 `auth-methods`／`auth-refresh`／`auth-with-oauth2`（不開放 records CRUD、密碼登入與重設密碼）。`/_/`、`_superusers` 與 settings／backups／logs 等 API 不代理（落到 SPA fallback）。Realtime 為 SSE，需關閉 buffering 並拉長 read timeout（OAuth2 完成通知走 Realtime）。

### Superuser
容器啟動時若有 `PB_SUPERUSER_EMAIL`／`PB_SUPERUSER_PASSWORD`，以 `superuser upsert` 建立／更新，供日後 Hono 以 Superuser SDK 寫入使用；管理後台僅能在內網直連 PocketBase 容器取用。

### 映像
- PocketBase：Alpine 多階段，下載固定版本 binary 並驗證 SHA256（依 `uname -m` 選擇 amd64／arm64，不依賴 BuildKit）；以非 root 使用者執行。
- Hono：Node 24 Alpine builder（tsc）＋ runtime（僅 production dependencies）。
- 基底映像固定 digest，沿用現行風格；dependabot 追蹤。

### 前端
- `pocketbase` SDK 指向同源 `/`；開發時 Vite proxy `/api` 到 `localhost:8090`。
- `useAuth` 持有 reactive 的使用者狀態（authStore 持久化於 localStorage），啟動時嘗試 `authRefresh`，離線或失敗時保留本機狀態，不阻塞 App。
- OAuth2 分兩種流程：一般瀏覽器使用彈窗（先同步開空白視窗再導向，避免被擋）；iOS 改用整頁跳轉，因切到背景會中斷 Realtime 連線。整頁跳轉回到 `/auth/callback`，驗證 `state` 後以授權碼換取登入。
- Service Worker 設定 `navigateFallbackDenylist: [/^\/api\//, /^\/_\//]`。

## Risks

- Google Console 需同時登記兩個重新導向 URI：`https://<網域>/api/oauth2-redirect`（彈窗）與 `https://<網域>/auth/callback`（iOS 整頁跳轉）。
- `$http.send` 為同步阻塞，日後長任務需 Hono 先回 202；串流功能不適用此轉接層。

## Repository layout

專案採 npm workspaces：根目錄單一 `package-lock.json`，`packages/web`（前端）與 `packages/server`（Hono）為 workspace，`packages/pocketbase` 只含 Dockerfile 與 `pb_hooks`，不是 npm package。Docker build context 為 repo 根目錄（`compose.yml` 以 `dockerfile: packages/*/Dockerfile` 指定），以便使用根目錄 lockfile 做 `npm ci --workspace=...`；PocketBase 的 context 仍為 `packages/pocketbase`。
