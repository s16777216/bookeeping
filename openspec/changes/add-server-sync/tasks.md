# Tasks

## 1. 後端

- [ ] PocketBase：建立 `nodes`／`edges`／`tags` collection（含 `user`、`client_id`、唯一索引、rule 全為 `null`）
- [ ] Hono：`PocketBaseStore` 介面與實作（以 Superuser 憑證呼叫 PocketBase REST）
- [ ] Hono：`POST /internal/sync/push`（逐筆 upsert、LWW、時間截斷、`duplicate_tag`）
- [ ] Hono：`GET /internal/sync/pull`（游標、分頁、`hasMore`）
- [ ] Hono 單元測試：LWW、stale、標籤去重、分頁與游標、未登入 401、跨使用者隔離
- [ ] `compose.yml`／Dockerfile：Hono 取得 `POCKETBASE_URL` 與 Superuser 憑證

## 2. 前端本機層

- [ ] Dexie v3：`dirty` 欄位與索引、`sync_meta` 表、既有資料升級
- [ ] Table hooks 標記 `dirty`、套用遠端資料時略過
- [ ] `seedOnly` 旗標（種子寫入設 true、使用者寫入設 false）

## 3. 同步引擎

- [ ] `lib/sync`：push／pull／套用（標籤 → 節點 → 收據、單一 transaction、LWW）
- [ ] 第一次登入合併與標籤去重重指向
- [ ] 帳號切換偵測與確認流程
- [ ] 觸發器（登入、前景、online、寫入防抖）、single-flight、指數退避
- [ ] 同步引擎單元測試（fake-indexeddb）：合併情境、冪等、dirty 不被吞、帳號切換

## 4. UI

- [ ] 設定頁「同步」區塊：狀態、上次同步時間、立即同步、錯誤提示
- [ ] 帳號切換確認對話

## 5. 驗證

- [ ] 兩個瀏覽器設定檔登入同一帳號，驗證新增、修改、刪除互相同步
- [ ] 離線寫入後恢復網路自動上傳
- [ ] 新裝置登入既有帳號不重複出現種子資料
