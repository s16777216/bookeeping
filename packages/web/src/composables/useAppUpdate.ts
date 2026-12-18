import { ref } from "vue";
import { registerSW } from "virtual:pwa-register";
import { checkForUpdate, type UpdateCheckResult } from "@/lib/updateCheck";

/** 檢查新版的間隔：給長時間不關閉的 PWA 使用 */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** 是否已有新版本在等待套用 */
const needRefresh = ref(false);

let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistration: ServiceWorkerRegistration | undefined;

function setup() {
  if (updateSW) return;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefresh.value = true;
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      swRegistration = registration;
      const check = () => {
        // 離線時不檢查，避免產生無意義的錯誤
        if (navigator.onLine) void registration.update().catch(() => {});
      };
      setInterval(check, CHECK_INTERVAL_MS);
      // 從背景切回前景（含 iOS 主畫面 PWA）時也檢查
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
    },
  });
}

/**
 * PWA 新版提示：偵測到新版時只顯示提示，由使用者決定何時重新載入，
 * 避免記帳表單填到一半被強制刷新。
 */
export function useAppUpdate() {
  setup();

  async function applyUpdate() {
    // 通知等待中的 service worker 接管並重新載入頁面
    await updateSW?.(true);
  }

/** 設定頁的「檢查更新」：立即向伺服器確認，有新版時也會讓橫幅回來 */
  async function checkNow(): Promise<UpdateCheckResult> {
    const result = await checkForUpdate(swRegistration, navigator.onLine);
    if (result === "available") needRefresh.value = true;
    return result;
  }

  function dismiss() {
    needRefresh.value = false;
  }

  return { needRefresh, applyUpdate, dismiss, checkNow };
}
