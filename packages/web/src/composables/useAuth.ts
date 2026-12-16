import { computed, ref } from "vue";
import { pb } from "@/lib/pocketbase";
import {
  buildAuthUrl,
  buildRedirectUrl,
  describeExchangeError,
  describeFailure,
  evaluateCallback,
  isIOS,
  savePending,
  takePending,
} from "@/lib/oauthRedirect";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

function readUser(): AuthUser | null {
  const record = pb.authStore.isValid ? pb.authStore.record : null;
  if (!record) return null;
  return {
    id: record.id,
    name: String(record.name ?? ""),
    email: String(record.email ?? ""),
  };
}

// 模組層級共用狀態：登入為可選，任何失敗都不影響離線記帳
const user = ref<AuthUser | null>(readUser());
/** 後端是否已啟用 Google 登入；null 表示尚未確認或無法連線 */
const googleAvailable = ref<boolean | null>(null);
const busy = ref(false);
const error = ref("");
/** 整頁跳轉登入回來後的結果；App 依此開啟帳號抽屜顯示成功或失敗 */
const redirectResult = ref<"success" | "error" | null>(null);

pb.authStore.onChange(() => {
  user.value = readUser();
});

/** 使用者自行關閉登入視窗時，SDK 會以 realtime 逾時／中斷結束，不算錯誤 */
function popupClosedByUser(err: unknown): boolean {
  const e = err as { isAbort?: boolean; status?: number };
  return e?.isAbort === true;
}

/**
 * iOS 整頁跳轉流程的第一步：取得授權網址後直接離開本頁。
 * 不依賴彈窗與 Realtime，回到 /auth/callback 後由 completeRedirectLogin 完成。
 */
async function startRedirectLogin() {
  const methods = await pb.collection("users").listAuthMethods();
  const provider = methods.oauth2.providers.find((p) => p.name === "google");
  if (!provider) throw new Error("Google 登入未啟用");
  const redirectUrl = buildRedirectUrl(window.location.origin);
  savePending(window.localStorage, {
    provider: provider.name,
    state: provider.state,
    codeVerifier: provider.codeVerifier,
    redirectUrl,
    createdAt: Date.now(),
  });
  window.location.assign(buildAuthUrl(provider.authURL, redirectUrl));
}

/** 在 /auth/callback 載入時呼叫：驗證 state 並以 code 換取登入，結果寫入 redirectResult */
export async function completeRedirectLogin(): Promise<void> {
  const pending = takePending(window.localStorage);
  const result = evaluateCallback(window.location.search, pending);
  if (!result.ok) {
    error.value = describeFailure(result.reason);
    redirectResult.value = "error";
    return;
  }
  try {
    await pb
      .collection("users")
      .authWithOAuth2Code(
        result.pending.provider,
        result.code,
        result.pending.codeVerifier,
        result.pending.redirectUrl,
      );
    redirectResult.value = "success";
  } catch (err) {
    console.error("[auth] Google 登入失敗", err);
    error.value = describeExchangeError(err);
    redirectResult.value = "error";
  }
}

/** 向後端確認是否啟用 Google 登入；失敗（離線等）時維持「未確認」 */
async function refreshAuthMethods() {
  try {
    const methods = await pb.collection("users").listAuthMethods();
    googleAvailable.value = methods.oauth2.providers.some(
      (provider) => provider.name === "google",
    );
  } catch {
    googleAvailable.value = null;
  }
}

export function useAuth() {
  /** 啟動時呼叫：離線或失敗時保留本機登入狀態 */
  async function init() {
    await refreshAuthMethods();
    // 離線啟動後恢復連線時自動重新確認，不必重新載入頁面
    window.addEventListener("online", () => void refreshAuthMethods());

    if (pb.authStore.isValid) {
      try {
        await pb.collection("users").authRefresh();
      } catch (err) {
        // 401/403：登入已失效才清除；網路錯誤（status 0）則保留
        const status = (err as { status?: number }).status;
        if (status === 401 || status === 403) pb.authStore.clear();
      }
    }
  }

  async function loginWithGoogle() {
    busy.value = true;
    error.value = "";

    // iOS：改用整頁跳轉（彈窗 + Realtime 在切回 App 時連線會被中斷）
    if (isIOS(navigator)) {
      try {
        await startRedirectLogin();
        // 頁面即將離開，維持忙碌狀態避免重複點擊
      } catch (err) {
        console.error("[auth] Google 登入失敗", err);
        error.value = "登入失敗，請稍後再試";
        busy.value = false;
      }
      return;
    }

    // iOS Safari / 獨立模式 PWA 只允許「使用者手勢同步呼叫」的 window.open。
    // SDK 在開窗前會先 await listAuthMethods / 建立 realtime 連線，已不算手勢，
    // 所以先同步開一個空白視窗，等 SDK 給出授權網址後再導向。
    const popup = window.open("", "pb-oauth2", "width=520,height=640");
    if (!popup) {
      error.value = "無法開啟登入視窗，請允許此網站的彈出視窗後再試";
      busy.value = false;
      return;
    }
    try {
      await pb.collection("users").authWithOAuth2({
        provider: "google",
        urlCallback: (url) => {
          popup.location.href = url;
        },
      });
    } catch (err) {
      console.error("[auth] Google 登入失敗", err);
      error.value = popupClosedByUser(err)
        ? "已取消登入"
        : "登入失敗，請稍後再試";
    } finally {
      if (!popup.closed) popup.close();
      busy.value = false;
    }
  }

  function logout() {
    pb.authStore.clear();
  }

  return {
    user,
    isLoggedIn: computed(() => user.value !== null),
    googleAvailable,
    busy,
    error,
    redirectResult,
    init,
    refreshAuthMethods,
    loginWithGoogle,
    logout,
  };
}
