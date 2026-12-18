import { describe, expect, it } from "vitest";
import { hasSeenWelcome, markWelcomeSeen, shouldShowWelcome } from "./welcome";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const fresh = { loggedIn: false, returnedFromLogin: false };

describe("shouldShowWelcome", () => {
  it("第一次開啟且未登入時顯示", () => {
    expect(shouldShowWelcome(memoryStorage(), fresh)).toBe(true);
  });

  it("標記看過之後不再顯示", () => {
    const storage = memoryStorage();
    markWelcomeSeen(storage);
    expect(hasSeenWelcome(storage)).toBe(true);
    expect(shouldShowWelcome(storage, fresh)).toBe(false);
  });

  it("已登入時不顯示", () => {
    expect(shouldShowWelcome(memoryStorage(), { ...fresh, loggedIn: true })).toBe(false);
  });

  it("剛從 Google 跳轉回來時不顯示", () => {
    expect(shouldShowWelcome(memoryStorage(), { ...fresh, returnedFromLogin: true })).toBe(false);
  });

  it("儲存空間讀不到時不擋人", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(shouldShowWelcome(broken, fresh)).toBe(false);
    expect(() => markWelcomeSeen(broken)).not.toThrow();
  });
});
