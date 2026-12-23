# Tasks

## 1. 後端

- [ ] PocketBase：以 `pb_migrations` 建立 `nodes`／`edges`／`tags` collection（含 `user`、`client_id`、`created`／`updated` autodate、唯一索引、rule 全為 `null`）
- [ ] PocketBase 映像：Dockerfile 複製 `pb_migrations`，`entrypoint.sh` 加 `--migrationsDir=/pb_migrations`
- [ ] Hono：`PocketBaseStore` 介面與實作（以 Superuser 憑證呼叫 PocketBase REST，快取 token、401 時重新登入）
- [ ] Hono：上傳資料的型別與範圍驗證（PocketBase 會悄悄轉換錯誤型別）
- [ ] Hono：`POST /internal/sync/push`（逐筆 upsert、LWW、時間截斷、`duplicate_tag`）
- [ ] Hono：`GET /internal/sync/pull`（游標、分頁、`hasMore`）
- [ ] Hono 單元測試：LWW、stale、標籤去重、分頁與游標（游標原字串往返不被改格式）、型別驗證、Superuser token 過期重登、未登入 401、跨使用者隔離
- [ ] `compose.yml`／Dockerfile：Hono 取得 `POCKETBASE_URL` 與 Superuser 憑證

## 2. 前端本機層

- [ ] Dexie v3：`dirty` 欄位與索引、`sync_meta` 表、既有資料升級
- [ ] 資料庫存取點改為可切換（`getDb`／`switchDb`，命名 `LedgerGraphDatabase[:<userId>]`），`activeDb` 記於 localStorage；圖論引擎、種子與測試改用存取點，切換後重新載入
- [ ] Table hooks 標記 `dirty`、套用遠端資料時略過
- [ ] `seedOnly` 旗標（種子寫入設 true、使用者寫入設 false）
- [ ] 訪客資料庫認領：`claimedBy` 標記並清空資料表

## 3. 同步引擎

- [ ] `lib/sync`：push／pull／套用（標籤 → 節點 → 收據、單一 transaction、LWW）
- [ ] 第一次登入合併（訪客 → 帳號資料庫）與標籤去重重指向
- [ ] 登入時比對使用中資料庫擁有者，不一致則切換資料庫後再同步
- [ ] 觸發器（登入、前景、online、寫入防抖）、single-flight、指數退避
- [ ] 同步引擎單元測試（fake-indexeddb）：合併情境、冪等、dirty 不被吞、資料庫切換與跨帳號不上傳

## 4. UI

- [ ] 設定頁「同步」區塊：狀態、上次同步時間、立即同步、錯誤提示

## 5. 驗證

- [ ] 兩個瀏覽器設定檔登入同一帳號，驗證新增、修改、刪除互相同步
- [ ] 離線寫入後恢復網路自動上傳
- [ ] 新裝置登入既有帳號不重複出現種子資料
- [ ] 帳號 A 登出、離線記帳後改登入 B：B 看不到 A 的資料，A 的待上傳變更也不會送到 B；再登入 A 後才上傳
