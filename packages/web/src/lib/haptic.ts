/**
 * 觸覺回饋。
 * - Android（瀏覽器／PWA）：Vibration API（navigator.vibrate）。
 * - iOS：Safari 不支援 Vibration API，改用非標準的 <input type="checkbox" switch>，
 *   切換開關時系統會給一下輕觸回饋。此為 hack，只有一種強度，
 *   且必須在使用者操作（點擊／觸控）的事件內呼叫才有效；日後 iOS 版本可能失效。
 * 兩者都不支援時直接略過，因此只能當加分回饋，不可作為唯一提示。
 */
function vibrate(pattern: number | number[]): boolean {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return false;
  try {
    navigator.vibrate(pattern);
  } catch {
    // 部分瀏覽器在無使用者操作時會丟錯，忽略即可
  }
  return true;
}

function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  // iPadOS 13+ 的 UA 偽裝成 Mac，用觸控點數區分
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

let iosSwitch: HTMLInputElement | null = null;

function iosTick(): void {
  if (typeof document === "undefined") return;
  try {
    if (!iosSwitch || !iosSwitch.isConnected) {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.setAttribute("aria-hidden", "true");
      input.tabIndex = -1;
      // 不可用 display:none，否則不會觸發回饋；改為視覺上隱藏
      input.style.cssText =
        "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
      document.body.appendChild(input);
      iosSwitch = input;
    }
    iosSwitch.click();
  } catch {
    // 忽略
  }
}

function feedback(pattern: number | number[], iosTicks: number): void {
  if (vibrate(pattern)) return;
  if (!isIOS()) return;
  for (let i = 0; i < iosTicks; i++) {
    if (i === 0) iosTick();
    else setTimeout(iosTick, i * 90);
  }
}

export const haptic = {
  /** 輕點：計算機按鍵 */
  tap: () => feedback(10, 1),
  /** 成功：儲存收據 */
  success: () => feedback([20, 40, 20], 2),
  /** 警示：刪除 */
  warn: () => feedback(40, 1),
};
