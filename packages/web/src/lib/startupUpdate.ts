/**
 * 開啟 app 時，如果新版 service worker 已下載好在等待中，就直接套用。
 * 只看本機狀態、不連網路，沒有新版時幾乎不影響啟動時間。
 * 使用中發現的新版仍由 UpdateBanner 提示，避免表單填到一半被重新載入。
 */

/** 上次自動套用的時間；用來避免套用失敗時不斷重新載入 */
const ATTEMPT_KEY = "pwa-auto-update-at";
const RETRY_AFTER_MS = 60 * 1000;
/** 新版遲遲沒接手時，放棄並照常進入目前版本 */
const TIMEOUT_MS = 8 * 1000;

export interface StartupUpdateEnv {
  serviceWorker?: ServiceWorkerContainer;
  storage: Pick<Storage, "getItem" | "setItem">;
  reload: () => void;
  now?: () => number;
}

/**
 * @param onApplying 確定要套用時呼叫（顯示「更新中」畫面）
 * @returns true：頁面即將重新載入，不要掛載 app
 */
export async function applyUpdateOnLaunch(
  env: StartupUpdateEnv,
  onApplying: () => void,
): Promise<boolean> {
  const { serviceWorker, storage, reload, now = Date.now } = env;
  // 沒有 controller 代表第一次安裝，沒有「舊版」需要替換
  if (!serviceWorker?.controller) return false;

  try {
    const waiting = (await serviceWorker.getRegistration())?.waiting;
    if (!waiting) return false;

    const lastAttempt = Number(storage.getItem(ATTEMPT_KEY) ?? 0);
    if (now() - lastAttempt < RETRY_AFTER_MS) return false;
    storage.setItem(ATTEMPT_KEY, String(now()));

    onApplying();

    return await new Promise<boolean>((resolve) => {
      const onControllerChange = () => {
        clearTimeout(timer);
        reload();
        resolve(true);
      };
      // 逾時後要移除監聽，避免使用到一半才突然重新載入
      const timer = setTimeout(() => {
        serviceWorker.removeEventListener("controllerchange", onControllerChange);
        resolve(false);
      }, TIMEOUT_MS);
      serviceWorker.addEventListener("controllerchange", onControllerChange, { once: true });
      waiting.postMessage({ type: "SKIP_WAITING" });
    });
  } catch {
    // 更新是附加功能，任何失敗都不可擋住啟動
    return false;
  }
}
