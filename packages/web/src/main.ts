import { createApp } from 'vue';
import App from '@/App.vue';
import '@/styles/main.css';
import { completeRedirectLogin } from '@/composables/useAuth';
import { closeOAuthPopup, isOAuthRedirectLanding } from '@/lib/oauthPopup';
import { isOAuthCallback } from '@/lib/oauthRedirect';

function mountApp() {
  createApp(App).mount('#app');
}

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
