# Tasks

## 1. 後端

- [x] PocketBase：以 `pb_migrations` 建立 `nodes`／`edges`／`tags` collection（含 `user`、`client_id`、`created`／`updated` autodate、唯一索引、rule 全為 `null`）
- [x] PocketBase 映像：Dockerfile 複製 `pb_migrations`，`entrypoint.sh` 加 `--migrationsDir=/pb_migrations`
- [x] Hono：`PocketBaseStore` 介面與實作（以 Superuser 憑證呼叫 PocketBase REST，快取 token、401 時重新登入）
- [x] Hono：上傳資料的型別與範圍驗證（PocketBase 會悄悄轉換錯誤型別）
- [x] Hono：`POST /internal/sync/push`（逐筆 upsert、LWW、時間截斷、`duplicate_tag`）
- [x] Hono：`GET /internal/sync/pull`（游標、分頁、`hasMore`）
- [x] Hono：`GET /internal/sync/status`（游標之後的變更筆數，嚴格大於、只回計數、未登入 401）
- [x] Hono 單元測試：LWW、stale、標籤去重、分頁與游標（游標原字串往返不被改格式）、status 計數（含自己上傳後同步完成為 0、無游標回總數）、型別驗證、Superuser token 過期重登、未登入 401、跨使用者隔離
- [x] `compose.yml`／Dockerfile：Hono 取得 `POCKETBASE_URL` 與 Superuser 憑證

## 2. 前端本機層

- [x] Dexie v3：`dirty` 欄位與索引、`sync_meta` 表、既有資料升級
- [x] 資料庫存取點改為可切換（`getDb`／`switchDb`，命名 `LedgerGraphDatabase[:<userId>]`），`activeDb` 記於 localStorage；圖論引擎、種子與測試改用存取點，切換後重新載入
- [x] Table hooks 標記 `dirty`、套用遠端資料時略過
- [x] `seedOnly` 判斷（改為記錄 `seedAt`，所有紀錄的 `updated_at` 仍等於它即視為只有種子，免去在 hook 內寫入另一張表）
- [x] 訪客資料庫認領：`claimedBy` 標記並清空資料表

## 3. 同步引擎

- [ ] `lib/sync`：push／pull／套用（標籤 → 節點 → 收據、單一 transaction、LWW）
- [ ] 第一次同步合併（訪客 → 帳號資料庫）與標籤去重重指向
- [ ] 同步時比對使用中資料庫擁有者，不一致則先下載再切換資料庫（下載失敗不切換）；登入本身不切換
- [ ] 手動入口 `syncNow()`：single-flight、離線／未登入檢查、失敗不自動重試；不加任何自動觸發
- [ ] 待上傳筆數（`dirty = 1`）的查詢，供 UI 顯示
- [ ] `checkRemote()`：呼叫 status、保存最近一次結果（同步成功時清除）；只在使用者操作時呼叫
- [ ] 同步引擎單元測試（fake-indexeddb）：合併情境、冪等、dirty 不被吞、資料庫切換與跨帳號不上傳、登入／寫入不觸發同步

## 4. UI

- [ ] 設定頁「同步」區塊：目前資料所屬（訪客／帳號）、待上傳筆數、遠端領先筆數、上次同步時間、檢查遠端、立即同步、離線停用與錯誤提示
- [ ] 底部導覽設定圖示：已登入綠點、待上傳或遠端領先時提醒色、未登入不顯示

## 5. 驗證

- [ ] 兩個瀏覽器設定檔登入同一帳號，驗證新增、修改、刪除在雙方各按「立即同步」後互相同步
- [ ] 離線寫入後恢復網路，不會自動上傳，按「立即同步」後才上傳
- [ ] 登入、回到前景、網路恢復、寫入、開啟設定頁都不觸發同步或檢查
- [ ] 兩台裝置：A 同步後，B 按「檢查遠端」顯示領先筆數，B 同步後歸零；B 自己剛同步完檢查為 0
- [ ] 新裝置登入既有帳號並同步，不重複出現種子資料
- [ ] 帳號 A 登出、離線記帳後改登入 B：登入後未同步前資料庫不變；B 同步後看不到 A 的資料，A 的待上傳變更也不會送到 B；再登入 A 並同步後才上傳
