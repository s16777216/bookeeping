/**
 * 觸覺回饋（程式觸發）。
 * 僅 Android 的瀏覽器／PWA 支援 Vibration API（navigator.vibrate）。
 * iOS Safari 不支援，且程式觸發的 switch 點擊也不會震（實測無效），
 * iOS 改由 `v-haptic` 指令（見 directives/haptic.ts）綁在被點擊的元素上。
 * 不支援時直接略過，因此只能當加分回饋，不可作為唯一提示。
 */
function vibrate(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // 部分瀏覽器在無使用者操作時會丟錯，忽略即可
  }
}

export const haptic = {
  /** 輕點：計算機按鍵 */
  tap: () => vibrate(10),
  /** 成功：儲存收據 */
  success: () => vibrate([20, 40, 20]),
  /** 警示：刪除 */
  warn: () => vibrate(40),
};
