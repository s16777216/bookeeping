## Why

目前 App 是純前端的 Local-first 架構，沒有任何後端。為了未來的備份與多裝置同步，需要先把後端基礎建設與使用者身分打通。本變更只建立「後端骨架 + Google 登入」，資料同步留待後續變更，避免一次處理過多風險。

## What Changes

- 新增 PocketBase 容器作為唯一對外的後端入口，負責帳號、OAuth2 與（未來的）資料 API；資料目錄掛載 volume。
- 新增內網 Hono 服務（`packages/server/`）：不對外開放，僅接受來自 PocketBase 且帶有共用密鑰的請求；目前只提供 `/internal/health` 與需登入的 `/internal/me` 以驗證整條鏈路。
- 新增 PocketBase `pb_hooks` 轉接層：`/api/custom/{path...}` 轉發至 Hono，並注入 `X-User-Id` 與 `X-Webhook-Secret`。
- Google 登入：PocketBase 的 `users` collection 啟用 Google OAuth2，Client ID／Secret 由環境變數注入，並於啟動時同步；停用密碼登入。
- Nginx 將白名單內的 `/api/*` 反向代理至 PocketBase（含 Realtime SSE）；`/_/` 管理後台與 superuser 相關 API 不對外。
- 前端新增 PocketBase SDK、`useAuth` composable 與「帳號」抽屜（Header 右上角入口），提供 Google 登入／登出。登入為可選，未登入時所有既有功能照常運作。
- PWA Service Worker 排除 `/api/`、`/_/` 的 navigation fallback，避免 OAuth redirect 被攔截。
- Compose 新增 `pocketbase`、`hono` 服務；Hono 不加入 `cloudflared-tunnel-network`、不發布 port。

## Non-goals

- 資料同步（collection 設計、增量 push/pull、衝突處理）。
- Hono 商業邏輯、Hono RPC（`hc`）型別共享。
- 多人協作與資料隔離規則（此階段 collection 只有內建 `users`）。
- 對外開放 PocketBase 管理後台。

## Capabilities

### New Capabilities
- `google-login`: 可選的 Google 帳號登入與登出，不影響離線記帳。

### Modified Capabilities
<!-- 無 -->

## Impact

- **新增／調整檔案**：`packages/server/`、`packages/pocketbase/`、`compose.yml`、`packages/web/nginx.conf`、`packages/web/vite.config.ts`、`.env.example`、`.gitignore`、`.github/dependabot.yml`、`.github/workflows/deploy.yml`、`packages/web/src/lib/pocketbase.ts`、`packages/web/src/composables/useAuth.ts`、`packages/web/src/components/sheets/AccountSheet.vue`、`HeaderBar.vue`、`App.vue`
- **外部設定（人工）**：Google Cloud Console 建立 OAuth client，redirect URI 為 `https://<網域>/api/oauth2-redirect` 與 `https://<網域>/auth/callback`（iOS）；Komodo Stack 設定環境變數 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`、`INTERNAL_SECRET`、`PB_SUPERUSER_EMAIL`、`PB_SUPERUSER_PASSWORD`。
- **使用者可見影響**：Header 右上角多一個帳號入口；其餘行為不變。
