import { ref } from "vue";
import { registerSW } from "virtual:pwa-register";

/** 檢查新版的間隔：給長時間不關閉的 PWA 使用 */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** 是否已有新版本在等待套用 */
const needRefresh = ref(false);

let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

function setup() {
  if (updateSW) return;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefresh.value = true;
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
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

  function dismiss() {
    needRefresh.value = false;
  }

  return { needRefresh, applyUpdate, dismiss };
}
