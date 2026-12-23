## Architecture

```
瀏覽器（Dexie）──► Nginx ──► PocketBase ──(/api/custom/sync/*)──► Hono ──(superuser)──► PocketBase collections
   本機優先                  解析身分，帶入 X-User-Id           LWW、去重、分頁          nodes / edges / tags
```

- 前端只與同源 `/api/custom/sync/*` 通訊；Nginx 與 pb_hooks 轉接層已涵蓋 `/api/custom/`，不需調整。
- Hono 以 `X-User-Id` 作為唯一身分來源，並以 Superuser 身分讀寫 PocketBase；使用者無法直接存取同步用的 collection。

## Decisions

### 儲存：PocketBase collections，僅供 Hono 存取
新增 `nodes`、`edges`、`tags` 三個 collection，以 `packages/pocketbase/pb_migrations/` 的 JS migration 建立（`serve` 時自動套用、只執行一次、有版本紀錄；不用 `onBootstrap`，那會每次啟動都執行）。`entrypoint.sh` 需加上 `--migrationsDir=/pb_migrations`，Dockerfile 需複製該目錄（未指定時預設目錄位於不可寫的執行檔旁）。皆含 `user`（relation 至 `users`，必填、`cascadeDelete`）與 `client_id`（前端 ULID，文字）；`(user, client_id)` 唯一索引。另須明確宣告 `created`／`updated` 兩個 autodate 欄位（新增的基礎 collection 不會自帶），`updated` 為 `onCreate` 與 `onUpdate` 皆開，並為 `updated` 建索引。所有 API rule 設為 `null`（僅 Superuser），瀏覽器不能繞過 Hono 直接讀寫，避免繞過 LWW 與驗證。

不直接使用 ULID 作為 PocketBase `id`：預設 id 規則為 15 碼小寫英數，且 ULID 大小寫會造成對映麻煩，故另存 `client_id`。

欄位與前端型別一一對應（`updated_at`、`is_deleted`、`executed_at` 等原樣保存；`tag_ids`、`items` 為 JSON）。`edges` 的 `from_node_id`、`to_node_id`、`tag_ids` 存的是 `client_id`，不使用 relation，因為同步到達順序不保證且軟刪除的節點仍需保留。

### 為何用 Hono 端點而不是前端直接打 PocketBase
需要「單筆 upsert＋逐筆 LWW 判定＋標籤去重」。PocketBase batch 為全有或全無，單筆因 LWW 被拒會使整批失敗；由 Hono 逐筆處理並回報每筆結果較單純。這也符合先前設計中 Hono 承接「需要自訂邏輯」的分工。

### 同步協定
- `POST /api/custom/sync/push`：body 為 `{ nodes: [], edges: [], tags: [] }`，每種最多 200 筆。回傳每筆結果：`accepted`、`stale`（伺服器版本較新，略過）、`duplicate_tag`（附上正規 `canonical` 的 `client_id`）。
- `GET /api/custom/sync/pull?cursor=<json>&limit=500`：以各 collection PocketBase 內建的 `updated`（伺服器時間）作為游標，回傳 `{ nodes, edges, tags, cursor, hasMore }`。游標為各 collection 最後一筆的 `(updated, id)` 複合位置，查詢條件為嚴格大於該位置（`updated > u || (updated = u && id > id)`）並依 `(updated, id)` 排序，因此不會重複最後一筆，同毫秒的紀錄也不會漏；用戶端套用仍保持冪等。
- `GET /api/custom/sync/status?cursor=<json>`：只回傳該使用者在游標之後的變更筆數 `{ nodes, edges, tags, total }`，不回傳任何資料內容。以同樣的複合游標條件計數，並以 `perPage=1` 讀取 PocketBase 的 `totalItems`；沒有游標（從未同步）時計算該使用者的全部筆數。由於每輪同步固定「先上傳再下載」，同步結束時游標已涵蓋自己上傳的紀錄，不會把自己的變更算成遠端領先。因為使用複合游標，同毫秒的紀錄也能精確計數。
- 游標使用伺服器時間而非裝置的 `updated_at`，避免裝置時鐘誤差造成漏拉。
- 游標為不透明字串，必須原樣使用 PocketBase 回傳的 `updated`（形如 `2026-12-23 02:48:32.602Z`），前端與 Hono 不得以 `toISOString()` 等方式重新格式化：改成 `T` 分隔的 ISO 格式去篩選不會報錯，但結果會是空的，造成漏資料。
- 單頁筆數上限為 1000（PocketBase 會截斷），預設 `limit=500`。

### 已驗證（PocketBase 0.40.6 實測）
- JS migration 以 `--migrationsDir` 指定目錄後，啟動時自動建立 collection、欄位與索引。
- 規則為 `null` 時匿名請求回 403；`(user, client_id)` 重複寫入被拒絕（`validation_not_unique`）。
- `updated` 於新增與更新時由伺服器設定，客戶端傳入值被忽略；120 筆連續寫入未出現同毫秒的 `updated`（低頻下的結果，仍保留 `>=` 與冪等套用）。
- `updated >= '<原字串>'` 篩選可用；以 `client_id='A' || client_id='B'` 串接可一次查多筆。
- Batch API 預設停用（403），本設計不使用批次。
- Superuser token 約 1 天有效；`Authorization` 直接放 token 或加 `Bearer` 皆可。**token 失效時 PocketBase 回 403（視為未登入），不是 401**，因此 Hono 對 401 與 403 都要重新登入（只重試一次）。
- PocketBase 會悄悄轉換錯誤型別（例如 `updated_at: "abc"` 存成 0），不會報錯，因此 Hono 必須自行驗證上傳資料的型別與範圍。

### 衝突：單筆最後寫入者勝，由伺服器強制
Hono 在 upsert 時比較請求的 `updated_at` 與伺服器版本，較舊或相等者回 `stale` 並不覆蓋。用戶端套用遠端變更時採同一規則（遠端 `updated_at` 較新才覆蓋）。個人記帳衝突罕見，不做欄位合併。
已知風險：`updated_at` 來自裝置時鐘，時鐘錯誤的裝置可能壓過較新的修改。接受此風險；Hono 對明顯超前伺服器時間（超過 5 分鐘）的 `updated_at` 以伺服器時間截斷。

### 刪除
沿用軟刪除（`is_deleted`），同步時保留墓碑；伺服器不提供實體刪除。

### 本機待上傳追蹤
Dexie 升級至 v3（每個資料庫各自升級）：
- 三張資料表新增 `dirty`（0／1，數字才能建立索引）
- 新增 `sync_meta` 表（key／value）：`cursor`、`lastSyncedAt`、`seedOnly`；訪客資料庫另有 `claimedBy`

以 Dexie table hooks 於本機寫入時設 `dirty = 1`；同步套用遠端資料時透過旗標略過 hook，避免回音。上傳成功後只在該筆 `updated_at` 仍等於上傳當時的值時才清除 `dirty`，避免吞掉上傳期間的新修改。

### 觸發時機與執行：第一版只有手動同步
唯一的觸發方式是設定頁的「立即同步」；登入、回到前景、網路恢復、寫入後都**不會**自動同步，也不做定時輪詢與 Realtime（日後視需要再加）。同一時間只允許一輪同步（single-flight），同步期間按鈕停用。失敗不自動重試，只在設定頁顯示原因，由使用者再按一次。順序固定為：先上傳再下載；套用時依 標籤 → 節點 → 收據 於單一 Dexie transaction 內寫入，避免參照中斷。
未登入或離線時不提供同步（按鈕停用並說明原因）；收到 401 時提示重新登入。以上都不影響本機功能。

因為不會自動上傳，設定頁需顯示「待上傳筆數」（`dirty = 1` 的紀錄數）與上次同步時間，讓使用者知道有多少變更尚未備份。

### 同步狀態顯示（類似 git status／fetch）
- **本機（ahead）**：待上傳筆數，隨本機寫入即時更新，不需連線。
- **遠端（behind）**：設定頁提供「檢查遠端」按鈕，呼叫 `sync/status` 取得遠端領先筆數；只讀、不下載、不寫入，且只在使用者按下時執行（不在開啟設定頁或回到前景時自動呼叫）。結果在下次同步成功或重新檢查前保留顯示，從未檢查時不顯示此欄。
- **導覽列提示**：已登入且「待上傳筆數 > 0」或「已檢查到遠端領先 > 0」時，設定圖示的小點改為提醒色；否則維持原本的已登入綠點，未登入不顯示。
- 不提供逐筆變更明細（新增／修改／刪除清單），第一版只顯示筆數。

### 第一次同步的合併（訪客資料庫 → 帳號資料庫）
合併發生在使用者第一次以該帳號按下「立即同步」時（登入本身不同步）；合併需要知道雲端是否有資料，所以必須在連線的同步流程內完成。「本機」指尚未被認領的訪客資料庫；帳號資料庫本身只與伺服器同步，不需合併。
- 「只有種子」判斷：`seedInitialData` 寫入時在 `sync_meta` 記下 `seedAt`（種子的共同 `updated_at`）；只要有任何紀錄的 `updated_at` 不等於 `seedAt`（使用者新增或修改過），就不算只有種子。這樣不必在 table hook 內再寫另一張表。
- 雲端為空：把訪客資料全部寫入帳號資料庫並上傳（含種子，視為使用者的初始資料）。
- 雲端有資料且 `seedOnly = true`：捨棄訪客種子，改採雲端資料，避免各裝置重複出現一組預設節點。
- 雲端有資料且 `seedOnly = false`：兩邊取聯集（id 不同故不衝突）；標籤依 `normalized_name` 去重。節點可能出現同名重複，由使用者自行封存，不做自動推測合併。
- 合併完成後，在訪客資料庫寫入 `claimedBy = <userId>` 並清空其資料表，之後另一帳號登入不會再次認領同一份資料。

### 套用與上傳的細節
- 上傳：先快照 `dirty = 1` 的紀錄，每批每種最多 200 筆；回應逐筆處理。`accepted`／`stale`／`invalid` 都解除待上傳（僅限該筆 `updated_at` 與上傳時相同）；`invalid` 計入結果讓畫面能提示。因標籤去重而產生新的待上傳收據時，最多再補傳 3 輪。
- 下載：每頁（含游標）在同一個 `applyRemote` transaction 內寫入，中途失敗不會留下游標前進但資料沒寫入的狀態；遠端 `updated_at` 較新才覆蓋，本機有未上傳修改但遠端較新時遠端勝（LWW）。游標沒有前進卻 `hasMore` 時中止，避免無窮迴圈。
- 資料庫切換順序：先把雲端資料下載到帳號資料庫（必要時併入訪客資料並認領），成功後才 `switchDb`，再做一輪上傳與下載。中途失敗時使用中資料庫不變；訪客資料以 id 寫入，重試是冪等的。

### 標籤去重
本機有 `&normalized_name` 唯一索引，且伺服器也以 `(user, normalized_name)`（僅非刪除）檢查。遇到同名但 id 不同：伺服器端以「先到者為正規標籤」，後上傳的回 `duplicate_tag` 並附上 `canonical`；用戶端據此把另一筆的 `tag_ids` 引用改指向正規標籤、受影響收據標為 `dirty`，並軟刪除重複者。第一次同步合併時，以雲端（帳號資料庫）已有的標籤為準，訪客的同名標籤不匯入、收據改引用雲端標籤。下載時若遇到同名但 id 不同的標籤（例如另一台裝置在互相看不到對方時各建了一筆）：一筆已刪除一筆未刪除則留未刪除的；兩筆都未刪除則留 ULID 較小者；輸家在本機移除，其收據改引用贏家並標為待上傳。

### 每帳號獨立本機資料庫
- 命名：訪客沿用既有的 `LedgerGraphDatabase`；登入帳號使用 `LedgerGraphDatabase:<userId>`，schema 與 v3 升級相同。
- `db` 由模組單例改為「使用中資料庫」的存取點（`getDb()`／`switchDb(name)`）；切換時關閉舊連線、開啟新連線，並讓圖論引擎重新載入資料。
- 「使用中資料庫」記錄在 localStorage（`activeDb`），啟動時據此開啟，不依賴登入狀態。因此登出後仍續用最後的資料庫，離線記帳照常，變更保留為待上傳。
- 資料庫切換發生在「立即同步」時，登入本身不切換：若登入帳號即使用中資料庫的擁有者，直接同步；若使用中是未認領的訪客資料庫，依上節合併進該帳號資料庫後切換；若使用中是另一個帳號的資料庫，則切換到該帳號的資料庫（不存在則建立並從伺服器下載，下載成功後才切換，失敗則維持原狀）。原使用中資料庫原封不動保留，其待上傳的變更不會被送到新帳號，待該帳號再次登入並同步時才上傳。
- 已登入但尚未同步前，使用中資料庫仍是原本那一份；設定頁需標示目前資料屬於「訪客」或哪個帳號，避免使用者誤以為已經是該帳號的資料。
- 同步引擎只會把「使用中資料庫」的內容送到「該資料庫擁有者」的帳號，兩者不一致時一律先切換，不存在跨帳號上傳的路徑。
- 舊帳號資料庫會留在裝置上；清除功能不在本變更範圍。

### `receipt_no`
僅為顯示用的隨機碼，不具唯一性、不參與同步判斷；同步時原樣保存。

## Risks

- Hono 需新增 `POCKETBASE_URL` 與 Superuser 憑證（`compose.yml` 目前只傳給 pocketbase 容器）；憑證只留在內網，不發布 port。Hono 快取 Superuser token，到期或收到 401 時重新登入。
- 只有手動同步，使用者忘記按時，裝置遺失或重裝 PWA 會失去尚未上傳的變更；以「待上傳筆數」降低此風險，是否加自動同步留待第二版。
- 初次同步資料量大時需分批上傳／下載；個人記帳預期為數千筆以內，分頁即可。
- `updated_at` 依賴裝置時鐘，詳見「衝突」一節。
- 每個帳號各佔一份 IndexedDB 容量，且舊帳號資料庫不會自動清除；個人記帳資料量小，暫不處理。
- `db` 改為可切換後，所有直接引用 `db` 的地方（圖論引擎、種子、測試）都需改為透過存取點取得。
- 同步的 collection 結構日後變動需為加欄位式相容；用戶端忽略未知欄位。
