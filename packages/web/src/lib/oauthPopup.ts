/**
 * PocketBase 完成 OAuth2 授權後，會把登入彈窗導向 `/_/#/auth/oauth2-redirect-success`
 * （失敗為 `-failure`）。原本由 PocketBase 管理後台的頁面負責關閉視窗，
 * 但 `/_/` 不對外，會落到本 App，所以由這裡認得該落地頁並自行關閉彈窗。
 * 登入結果已由 Realtime 傳回原頁面，彈窗不需要載入 App。
 */
const REDIRECT_PATH = "/_/";
const REDIRECT_HASH = /^#\/auth\/oauth2-redirect-(success|failure)\b/;

export function isOAuthRedirectLanding(location: { pathname: string; hash: string }): boolean {
  return location.pathname.startsWith(REDIRECT_PATH) && REDIRECT_HASH.test(location.hash);
}

/** 關閉彈窗；若瀏覽器不允許（非由腳本開啟），改顯示提示請使用者自行關閉 */
export function closeOAuthPopup(root: HTMLElement | null): void {
  window.close();
  // window.close() 失敗時頁面仍在，稍後顯示提示
  window.setTimeout(() => {
    if (!root) return;
    root.textContent = "登入流程已完成，請關閉此視窗並回到 App。";
    root.setAttribute("style", "padding:24px;font-family:sans-serif;color:#1a1a1a");
  }, 300);
}
