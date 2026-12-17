import { createApp } from 'vue';
import App from '@/App.vue';
import UpdatingScreen from '@/components/common/UpdatingScreen.vue';
import '@/styles/main.css';
import { completeRedirectLogin } from '@/composables/useAuth';
import { closeOAuthPopup, isOAuthRedirectLanding } from '@/lib/oauthPopup';
import { isOAuthCallback } from '@/lib/oauthRedirect';
import { applyUpdateOnLaunch } from '@/lib/startupUpdate';

function mountApp() {
  createApp(App).mount('#app');
}

async function start() {
  // 已下載好的新版在這裡套用：要在掛載 app、處理登入回呼之前
  let updatingScreen: ReturnType<typeof createApp> | null = null;
  const reloading = await applyUpdateOnLaunch(
    {
      serviceWorker: navigator.serviceWorker,
      storage: window.sessionStorage,
      reload: () => window.location.reload(),
    },
    () => {
      updatingScreen = createApp(UpdatingScreen);
      updatingScreen.mount('#app');
    },
  );
  if (reloading) return;
  (updatingScreen as ReturnType<typeof createApp> | null)?.unmount();

  if (isOAuthRedirectLanding(window.location)) {
    // 桌面彈窗流程完成後會落到這裡：直接關閉，不載入整個 App
    closeOAuthPopup(document.getElementById('app'));
  } else if (isOAuthCallback(window.location.pathname)) {
    // iOS 整頁跳轉流程：先完成登入，再清掉網址上的 code / state 後進入 App
    void completeRedirectLogin().finally(() => {
      window.history.replaceState(null, '', '/');
      mountApp();
    });
  } else {
    mountApp();
  }
}

void start();
