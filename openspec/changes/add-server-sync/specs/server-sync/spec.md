## ADDED Requirements

### Requirement: Optional Account Sync
系統 SHALL 讓已登入的使用者手動把節點、收據與標籤同步到伺服器，並在同一帳號的其他裝置還原；同步 MUST 為選用且 MUST NOT 影響離線記帳。

#### Scenario: 未登入或後端無法連線
- **WHEN** 使用者未登入、離線或後端無法連線
- **THEN** 記帳、節點管理與圖論分析照常運作，不顯示錯誤，變更保留在本機待上傳

#### Scenario: 手動同步上傳本機變更
- **WHEN** 已登入使用者執行「立即同步」並成功
- **THEN** 本機待上傳的節點、收據與標籤被送到伺服器，且上傳成功的紀錄不再標為待上傳

#### Scenario: 其他裝置取得變更
- **WHEN** 同一帳號在另一台裝置新增、修改或刪除了收據並已同步，本裝置執行「立即同步」
- **THEN** 本裝置的收據清單與餘額反映該變更

#### Scenario: 離線寫入後手動同步
- **WHEN** 使用者離線新增收據，之後網路恢復並執行「立即同步」
- **THEN** 該收據被上傳到伺服器

### Requirement: Manual Sync Only
系統 MUST 僅在使用者明確執行「立即同步」時同步，MUST NOT 因其他事件自動同步。

#### Scenario: 登入不觸發同步
- **WHEN** 使用者完成 Google 登入
- **THEN** 系統不會自動上傳或下載任何資料，使用中的本機資料庫也不改變

#### Scenario: 回到前景或網路恢復不觸發同步
- **WHEN** App 回到前景、網路由離線恢復，或使用者新增、修改、刪除收據
- **THEN** 系統不自動同步，變更只標記為待上傳

#### Scenario: 同步期間重複點擊
- **WHEN** 一輪同步尚未結束時使用者再次點擊「立即同步」
- **THEN** 不會同時啟動第二輪同步

#### Scenario: 失敗不自動重試
- **WHEN** 同步因離線或伺服器錯誤失敗
- **THEN** 系統不自動重試，本機資料維持原狀，使用者可再次手動同步

### Requirement: Per-Record Last-Writer-Wins
系統 SHALL 以單筆紀錄的 `updated_at` 判定衝突，較新者勝；伺服器 MUST 強制此規則，不得被較舊的請求覆蓋。

#### Scenario: 較舊的上傳被拒
- **WHEN** 裝置上傳的紀錄 `updated_at` 小於或等於伺服器版本
- **THEN** 伺服器不覆蓋並回報該筆為 stale，其餘紀錄不受影響，該裝置下一次下載後取得較新版本

#### Scenario: 較新的遠端變更覆蓋本機
- **WHEN** 下載到的紀錄 `updated_at` 大於本機版本
- **THEN** 本機以遠端版本覆蓋，且不被標為待上傳

#### Scenario: 裝置時鐘超前
- **WHEN** 上傳的 `updated_at` 超過伺服器時間 5 分鐘以上
- **THEN** 伺服器以伺服器時間取代該值再判定

### Requirement: Soft Delete Propagation
系統 SHALL 以軟刪除傳遞刪除，伺服器 MUST NOT 實體刪除紀錄。

#### Scenario: 刪除收據
- **WHEN** 使用者在一台裝置刪除收據並同步
- **THEN** 其他裝置同步後該收據不再顯示，伺服器仍保留 `is_deleted = true` 的墓碑

### Requirement: Incremental Pull By Server Cursor
系統 SHALL 以伺服器時間游標增量下載變更，且套用 MUST 具冪等性。

#### Scenario: 分頁下載
- **WHEN** 伺服器變更筆數超過單頁上限
- **THEN** 回應標示尚有更多資料，用戶端持續下載直到完成，且游標在每頁成功套用後才前進

#### Scenario: 重複套用
- **WHEN** 同一批變更因同毫秒邊界或重試被下載兩次
- **THEN** 本機資料與只套用一次相同

#### Scenario: 套用順序
- **WHEN** 一批變更同時含標籤、節點與收據
- **THEN** 系統在單一交易內依標籤、節點、收據順序寫入，收據不會短暫指向不存在的節點

### Requirement: First Sync Merge
系統 SHALL 在使用者第一次以某帳號手動同步時，把尚未被認領的訪客資料與雲端資料合併，且不得讓各裝置的預設種子資料重複出現。

#### Scenario: 雲端為空
- **WHEN** 雲端沒有任何資料
- **THEN** 本機全部資料（含初始節點）被上傳

#### Scenario: 本機只有未動過的種子且雲端有資料
- **WHEN** 本機資料僅為初始種子、使用者尚未修改，且雲端已有資料
- **THEN** 系統捨棄本機種子並採用雲端資料

#### Scenario: 兩邊都有使用者資料
- **WHEN** 本機與雲端都有使用者建立的資料
- **THEN** 系統取聯集，不覆蓋任何一邊的資料

### Requirement: Tag De-duplication
系統 SHALL 依正規化名稱保持標籤唯一；同名但 id 不同時 MUST 合併為較早建立者並更新收據引用。

#### Scenario: 兩台裝置各建同名標籤
- **WHEN** 兩台裝置各自建立「餐飲」標籤並先後同步
- **THEN** 只保留較早建立的標籤，兩邊收據的標籤引用都指向它，另一筆被軟刪除

### Requirement: Per-Account Local Database
系統 SHALL 為每個登入帳號使用獨立的本機資料庫，且 MUST NOT 把一個帳號資料庫的內容上傳到另一個帳號。

#### Scenario: 同一裝置改登入另一帳號
- **WHEN** 使用者以帳號 A 使用過本裝置，之後改以帳號 B 登入並執行「立即同步」
- **THEN** 系統下載帳號 B 的資料成功後切換到帳號 B 的資料庫；帳號 A 的資料庫保持原樣且不上傳任何內容

#### Scenario: 登入後尚未同步
- **WHEN** 使用者改以帳號 B 登入但尚未執行「立即同步」
- **THEN** 使用中的資料庫仍是原本那一份，且不會有任何資料被上傳到帳號 B

#### Scenario: 切換下載失敗
- **WHEN** 切換到帳號 B 的資料庫時下載失敗
- **THEN** 系統維持原本使用中的資料庫，不切換

#### Scenario: 登出後繼續離線記帳
- **WHEN** 使用者登出後新增收據
- **THEN** 收據寫入最後使用的資料庫並保留為待上傳；之後再次以同一帳號登入並同步時才上傳

#### Scenario: 登出期間的變更不會流向其他帳號
- **WHEN** 使用者在帳號 A 的資料庫中有待上傳的變更，登出後改以帳號 B 登入並同步
- **THEN** 這些變更不會上傳到帳號 B，直到帳號 A 再次登入並同步

#### Scenario: 訪客資料只被認領一次
- **WHEN** 訪客資料已在第一次同步時併入帳號 A，之後帳號 B 在同一裝置登入並同步
- **THEN** 帳號 B 不會取得該筆訪客資料

#### Scenario: 登出
- **WHEN** 使用者登出
- **THEN** 本機資料保留，且在再次登入並同步前不與伺服器往來

### Requirement: Server Access Control
同步用的資料 MUST 僅能透過 Hono 同步端點存取，且每個請求只能讀寫自己的資料。

#### Scenario: 未登入存取同步端點
- **WHEN** 未帶登入身分的請求呼叫上傳或下載
- **THEN** 伺服器回應 401 且不回傳任何資料

#### Scenario: 直接存取 collection
- **WHEN** 瀏覽器以 PocketBase SDK 直接讀寫同步用的 collection
- **THEN** 請求被拒絕

#### Scenario: 跨使用者隔離
- **WHEN** 使用者 A 的請求涉及使用者 B 的 `client_id`
- **THEN** 伺服器只在 A 的資料範圍內處理，不讀取或修改 B 的紀錄
