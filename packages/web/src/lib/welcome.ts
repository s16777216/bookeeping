/** 登入歡迎畫面只在第一次開啟時顯示；按「先不登入」或登入成功後就不再出現 */
const SEEN_KEY = "bookeeping:welcome-seen";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export function hasSeenWelcome(storage: Storage): boolean {
  try {
    return storage.getItem(SEEN_KEY) === "1";
  } catch {
    // 無法讀取儲存空間（隱私模式等）時不要每次都擋在歡迎畫面
    return true;
  }
}

export function markWelcomeSeen(storage: Storage): void {
  try {
    storage.setItem(SEEN_KEY, "1");
  } catch {
    // 寫不進去就算了：下次開啟會再顯示一次，不影響使用
  }
}

/** 已登入或剛從 Google 跳轉回來（成功或失敗）都不需要再問一次 */
export function shouldShowWelcome(
  storage: Storage,
  state: { loggedIn: boolean; returnedFromLogin: boolean },
): boolean {
  if (state.loggedIn || state.returnedFromLogin) return false;
  return !hasSeenWelcome(storage);
}
