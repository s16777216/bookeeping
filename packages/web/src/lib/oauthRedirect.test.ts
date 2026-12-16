import { describe, expect, it } from "vitest";
import {
  buildAuthUrl,
  buildRedirectUrl,
  describeExchangeError,
  describeFailure,
  evaluateCallback,
  isIOS,
  isOAuthCallback,
  savePending,
  takePending,
  type PendingOAuth,
} from "@/lib/oauthRedirect";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const pending: PendingOAuth = {
  provider: "google",
  state: "s1",
  codeVerifier: "v1",
  redirectUrl: "https://example.com/auth/callback",
  createdAt: 1_000,
};

describe("isIOS", () => {
  it("辨識 iPhone / iPad", () => {
    expect(isIOS({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" })).toBe(true);
    expect(isIOS({ userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)" })).toBe(true);
  });
  it("辨識桌面版模式的 iPadOS（UA 為 Mac 但有觸控）", () => {
    expect(isIOS({ userAgent: "Mozilla/5.0 (Macintosh)", platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
  });
  it("不誤判一般 Mac 與其他平台", () => {
    expect(isIOS({ userAgent: "Mozilla/5.0 (Macintosh)", platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(isIOS({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", platform: "Win32" })).toBe(false);
    expect(isIOS({ userAgent: "Mozilla/5.0 (Linux; Android 14)" })).toBe(false);
  });
});

describe("網址", () => {
  it("只把 /auth/callback 視為回跳頁", () => {
    expect(isOAuthCallback("/auth/callback")).toBe(true);
    expect(isOAuthCallback("/")).toBe(false);
    expect(isOAuthCallback("/auth/callback/x")).toBe(false);
  });
  it("組出 redirect URL 與授權網址（需編碼）", () => {
    expect(buildRedirectUrl("https://example.com")).toBe("https://example.com/auth/callback");
    expect(
      buildAuthUrl(
        "https://accounts.google.com/o/oauth2/auth?x=1&redirect_uri=",
        "https://example.com/auth/callback",
      ),
    ).toBe(
      "https://accounts.google.com/o/oauth2/auth?x=1&redirect_uri=https%3A%2F%2Fexample.com%2Fauth%2Fcallback",
    );
  });
});

describe("暫存", () => {
  it("讀取後即清除，不能重複使用", () => {
    const storage = memoryStorage();
    savePending(storage, pending);
    expect(takePending(storage, 2_000)).toEqual(pending);
    expect(takePending(storage, 2_000)).toBeNull();
  });
  it("逾時、損毀、缺欄位都視為無效", () => {
    const storage = memoryStorage();
    savePending(storage, pending);
    expect(takePending(storage, 1_000 + 10 * 60 * 1000 + 1)).toBeNull();
    storage.setItem("pb_oauth_pending", "{not json");
    expect(takePending(storage)).toBeNull();
    storage.setItem("pb_oauth_pending", JSON.stringify({ provider: "google" }));
    expect(takePending(storage)).toBeNull();
  });
});

describe("evaluateCallback", () => {
  it("state 相符且有 code 才成功", () => {
    expect(evaluateCallback("?code=abc&state=s1", pending)).toEqual({ ok: true, code: "abc", pending });
  });
  it("state 不符（可能是 CSRF）一律拒絕", () => {
    expect(evaluateCallback("?code=abc&state=other", pending)).toEqual({ ok: false, reason: "state-mismatch" });
  });
  it("讀不到暫存時回報 no-pending", () => {
    expect(evaluateCallback("?code=abc&state=s1", null)).toEqual({ ok: false, reason: "no-pending" });
  });
  it("缺少 code 或 state 時回報 missing-code", () => {
    expect(evaluateCallback("?state=s1", pending)).toEqual({ ok: false, reason: "missing-code" });
    expect(evaluateCallback("?code=abc", pending)).toEqual({ ok: false, reason: "missing-code" });
  });
  it("使用者在 Google 取消授權", () => {
    expect(evaluateCallback("?error=access_denied&state=s1", pending)).toEqual({ ok: false, reason: "cancelled" });
  });
});

describe("錯誤訊息", () => {
  it("每種失敗原因都有可辨識的代碼", () => {
    expect(describeFailure("cancelled")).toBe("已取消登入");
    expect(describeFailure("no-pending")).toContain("no-pending");
    expect(describeFailure("missing-code")).toContain("missing-code");
    expect(describeFailure("state-mismatch")).toContain("state-mismatch");
  });
  it("換取登入失敗時附上狀態碼與伺服器訊息", () => {
    expect(describeExchangeError({ status: 400, response: { message: "Failed to authenticate." } })).toBe(
      "登入失敗（exchange 400：Failed to authenticate.）",
    );
    expect(describeExchangeError(new Error("boom"))).toBe("登入失敗（exchange 0：boom）");
    expect(describeExchangeError(undefined)).toBe("登入失敗（exchange 0：未知錯誤）");
  });
});
