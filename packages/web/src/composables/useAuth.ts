import { computed, ref } from "vue";
import { pb } from "@/lib/pocketbase";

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

pb.authStore.onChange(() => {
  user.value = readUser();
});

export function useAuth() {
  /** 啟動時呼叫：離線或失敗時保留本機登入狀態 */
  async function init() {
    try {
      const methods = await pb.collection("users").listAuthMethods();
      googleAvailable.value = methods.oauth2.providers.some(
        (provider) => provider.name === "google",
      );
    } catch {
      googleAvailable.value = null;
    }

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
    try {
      await pb.collection("users").authWithOAuth2({ provider: "google" });
    } catch {
      error.value = "登入失敗，請稍後再試";
    } finally {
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
    init,
    loginWithGoogle,
    logout,
  };
}
