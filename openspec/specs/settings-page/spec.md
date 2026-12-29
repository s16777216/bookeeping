# settings-page Specification

## Purpose
提供底部導覽的「設定」分頁，集中帳號登入與登出、前後端版本與手動檢查更新等入口。

## Requirements

### Requirement: Settings Tab
系統 SHALL 在底部導覽提供「設定」分頁；設定分頁 MUST 有自己的頂欄（標題），且不顯示 header，底部導覽維持可用。

#### Scenario: 切換分頁
- **WHEN** 使用者點擊底部導覽的「設定」，之後切回其他分頁
- **THEN** 設定分頁顯示帳號與關於區塊，切回後顯示該分頁與 header

#### Scenario: 已登入提示
- **WHEN** 使用者已登入
- **THEN** 底部導覽的設定圖示上顯示小綠點

### Requirement: Version Display And Update Check
設定頁 SHALL 顯示前端版本（commit SHA 與建置時間）與後端版本，並提供手動「檢查更新」。

#### Scenario: 有新版本
- **WHEN** 使用者點擊「檢查更新」且伺服器上有新版
- **THEN** 顯示「有新版本可以更新」與「立即更新」按鈕，按下後套用新版並重新載入

#### Scenario: 已是最新
- **WHEN** 使用者點擊「檢查更新」且沒有新版
- **THEN** 顯示「已是最新版本」

#### Scenario: 離線
- **WHEN** 使用者離線時點擊「檢查更新」
- **THEN** 顯示「目前離線，無法檢查」，不發出請求

#### Scenario: 後端沒有回應
- **WHEN** 後端無法連線
- **THEN** 不顯示後端版本，其餘功能不受影響
