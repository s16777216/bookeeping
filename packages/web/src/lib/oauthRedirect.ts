/**
 * iOS（尤其是主畫面 PWA）切到背景時會中斷 Realtime(SSE) 連線，
 * 彈窗 + Realtime 的 OAuth2 流程在導回 App 時會失敗。
 * 改用整頁跳轉：離開前把 state / codeVerifier 存起來，
 * 授權後回到 /auth/callback，再用 code 向 PocketBase 換取登入。
 */
export const CALLBACK_PATH = "/auth/callback";

const STORAGE_KEY = "pb_oauth_pending";
/** 授權流程最長有效時間，避免殘留的舊資料被誤用 */
const MAX_AGE_MS = 10 * 60 * 1000;

export interface PendingOAuth {
  provider: string;
  state: string;
  codeVerifier: string;
  redirectUrl: string;
  createdAt: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type CallbackResult =
  | { ok: true; code: string; pending: PendingOAuth }
  | { ok: false; reason: FailureReason };

/**
 * cancelled：使用者在 Google 取消
 * no-pending：讀不到離開前存的暫存（逾時，或回跳落在不同的瀏覽環境，例如 iOS 的內建瀏覽視窗）
 * missing-code：回跳網址缺少 code 或 state
 * state-mismatch：state 與暫存不符
 */
export type FailureReason = "cancelled" | "no-pending" | "missing-code" | "state-mismatch";

/** 顯示在帳號抽屜的訊息：附上原因代碼，方便在沒有 console 的手機上回報 */
export function describeFailure(reason: FailureReason): string {
  switch (reason) {
    case "cancelled":
      return "已取消登入";
    case "no-pending":
      return "登入失敗（no-pending：找不到登入暫存資料，請回報此訊息）";
    case "missing-code":
      return "登入失敗（missing-code：回跳網址缺少授權碼）";
    case "state-mismatch":
      return "登入失敗（state-mismatch：授權狀態不符）";
  }
}

/** 向 PocketBase 換取登入失敗時的訊息，附上狀態碼與伺服器回應 */
export function describeExchangeError(err: unknown): string {
  const e = err as { status?: number; response?: { message?: string }; message?: string };
  const status = e?.status ?? 0;
  const detail = e?.response?.message || e?.message || "未知錯誤";
  return `登入失敗（exchange ${status}：${detail}）`;
}

/** iPhone / iPad / iPod，含「桌面版網站」模式下的 iPadOS（UA 偽裝成 Mac） */
export function isIOS(nav: { userAgent: string; platform?: string; maxTouchPoints?: number }): boolean {
  if (/iPad|iPhone|iPod/.test(nav.userAgent)) return true;
  return nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
}

export function isOAuthCallback(pathname: string): boolean {
  return pathname === CALLBACK_PATH;
}

export function buildRedirectUrl(origin: string): string {
  return origin + CALLBACK_PATH;
}

/** PocketBase 回傳的 authURL 以 `redirect_uri=` 結尾，需自行接上 redirect URL */
export function buildAuthUrl(authURL: string, redirectUrl: string): string {
  return authURL + encodeURIComponent(redirectUrl);
}

export function savePending(storage: StorageLike, pending: PendingOAuth): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(pending));
}

/** 讀出並清除暫存；不存在、損毀或逾時都回傳 null */
export function takePending(storage: StorageLike, now = Date.now()): PendingOAuth | null {
  const raw = storage.getItem(STORAGE_KEY);
  storage.removeItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingOAuth>;
    if (
      typeof value.provider !== "string" ||
      typeof value.state !== "string" ||
      typeof value.codeVerifier !== "string" ||
      typeof value.redirectUrl !== "string" ||
      typeof value.createdAt !== "number"
    ) {
      return null;
    }
    if (now - value.createdAt > MAX_AGE_MS) return null;
    return value as PendingOAuth;
  } catch {
    return null;
  }
}

/** 驗證回跳網址：必須有暫存、state 相符且帶有 code（防 CSRF） */
export function evaluateCallback(search: string, pending: PendingOAuth | null): CallbackResult {
  const params = new URLSearchParams(search);
  // 使用者在 Google 按取消：error=access_denied
  if (params.get("error")) return { ok: false, reason: "cancelled" };
  const code = params.get("code");
  const state = params.get("state");
  if (!pending) return { ok: false, reason: "no-pending" };
  if (!code || !state) return { ok: false, reason: "missing-code" };
  if (state !== pending.state) return { ok: false, reason: "state-mismatch" };
  return { ok: true, code, pending };
}
