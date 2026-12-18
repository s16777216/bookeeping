## MODIFIED Requirements

### Requirement: Optional Google Sign-In
系統 SHALL 提供可選的 Google 帳號登入與登出；是否登入 MUST NOT 影響既有的離線記帳功能。

#### Scenario: 未登入使用 App
- **WHEN** 使用者尚未登入或後端無法連線
- **THEN** 記帳、節點管理與圖論分析等功能照常運作，不顯示錯誤或阻擋操作

#### Scenario: 透過 Google 登入
- **WHEN** 使用者開啟設定頁並點擊「使用 Google 登入」且完成授權
- **THEN** 設定頁顯示使用者名稱或 Email 與「登出」按鈕，且重新開啟 App 後維持登入狀態

#### Scenario: iOS 以整頁跳轉登入
- **WHEN** iOS 使用者點擊「使用 Google 登入」並完成授權
- **THEN** 系統回到 `/auth/callback` 完成登入，並開啟設定分頁顯示結果

#### Scenario: 登入失敗
- **WHEN** 授權被取消、回跳資料驗證失敗或後端拒絕換取登入
- **THEN** 設定頁顯示失敗訊息，本機記帳資料與功能不受影響

#### Scenario: 登出
- **WHEN** 已登入的使用者點擊「登出」
- **THEN** 系統清除登入狀態並回到未登入畫面，本機 IndexedDB 資料不受影響

#### Scenario: 後端未啟用 Google 登入
- **WHEN** 後端未設定 Google OAuth 或無法連線
- **THEN** 設定頁顯示「目前無法登入」的提示並停用登入按鈕
