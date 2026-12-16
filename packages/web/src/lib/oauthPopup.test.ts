import { describe, expect, it } from "vitest";
import { isOAuthRedirectLanding } from "@/lib/oauthPopup";

describe("isOAuthRedirectLanding", () => {
  it("認得 PocketBase 授權成功與失敗的落地頁", () => {
    expect(isOAuthRedirectLanding({ pathname: "/_/", hash: "#/auth/oauth2-redirect-success" })).toBe(true);
    expect(isOAuthRedirectLanding({ pathname: "/_/", hash: "#/auth/oauth2-redirect-failure" })).toBe(true);
  });

  it("一般頁面與其他 hash 不受影響", () => {
    expect(isOAuthRedirectLanding({ pathname: "/", hash: "" })).toBe(false);
    expect(isOAuthRedirectLanding({ pathname: "/", hash: "#/auth/oauth2-redirect-success" })).toBe(false);
    expect(isOAuthRedirectLanding({ pathname: "/_/", hash: "#/collections" })).toBe(false);
    expect(isOAuthRedirectLanding({ pathname: "/_/", hash: "" })).toBe(false);
  });
});
