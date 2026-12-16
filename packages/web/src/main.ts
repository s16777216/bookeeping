import { createApp } from 'vue';
import App from '@/App.vue';
import '@/styles/main.css';
import { closeOAuthPopup, isOAuthRedirectLanding } from '@/lib/oauthPopup';

// Google 登入彈窗完成後會落到這裡：直接關閉，不載入整個 App
if (isOAuthRedirectLanding(window.location)) {
  closeOAuthPopup(document.getElementById('app'));
} else {
  createApp(App).mount('#app');
}
