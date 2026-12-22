import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 測試環境是 node（沒有 DOM），以最小替身模擬 navigator 與 document
type FakeInput = {
  checked: boolean;
  isConnected: boolean;
  type: string;
  style: { cssText: string };
  tabIndex: number;
  attrs: Record<string, string>;
  setAttribute(k: string, v: string): void;
  click(): void;
};

let created: FakeInput[];

function stubDocument() {
  created = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const el: FakeInput = {
        checked: false,
        isConnected: false,
        type: "",
        style: { cssText: "" },
        tabIndex: 0,
        attrs: {},
        setAttribute(k, v) {
          this.attrs[k] = v;
        },
        click() {
          this.checked = !this.checked;
        },
      };
      created.push(el);
      return el;
    },
    body: {
      appendChild: (el: FakeInput) => {
        el.isConnected = true;
      },
    },
  });
}

function stubNavigator(nav: Record<string, unknown>) {
  vi.stubGlobal("navigator", { userAgent: "", platform: "", maxTouchPoints: 0, ...nav });
}

// 每個測試重新載入模組，避免快取到上一次建立的 switch
async function load() {
  vi.resetModules();
  return (await import("./haptic")).haptic;
}

beforeEach(() => stubDocument());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("haptic", () => {
  it("支援時呼叫 navigator.vibrate", async () => {
    const vibrate = vi.fn(() => true);
    stubNavigator({ vibrate });
    const haptic = await load();
    haptic.tap();
    haptic.success();
    haptic.warn();
    expect(vibrate.mock.calls).toEqual([[10], [[20, 40, 20]], [40]]);
    expect(created).toHaveLength(0);
  });

  it("vibrate 丟錯時被吞掉", async () => {
    stubNavigator({
      vibrate: () => {
        throw new Error("blocked");
      },
    });
    const haptic = await load();
    expect(() => haptic.success()).not.toThrow();
  });

  it("非 iOS 且不支援時不做任何事", async () => {
    stubNavigator({ userAgent: "Mozilla/5.0 (Windows NT 10.0)" });
    const haptic = await load();
    haptic.tap();
    expect(created).toHaveLength(0);
  });

  it("iOS 改用 switch checkbox，success 會點兩下並重用同一個元素", async () => {
    vi.useFakeTimers();
    stubNavigator({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
    const haptic = await load();
    haptic.success();
    expect(created).toHaveLength(1);
    expect(created[0].attrs.switch).toBe("");
    expect(created[0].type).toBe("checkbox");
    expect(created[0].checked).toBe(true);
    vi.advanceTimersByTime(100);
    expect(created[0].checked).toBe(false);
    haptic.tap();
    expect(created).toHaveLength(1);
    expect(created[0].checked).toBe(true);
  });

  it("iPadOS（UA 偽裝成 Mac）以觸控點數判斷為 iOS", async () => {
    stubNavigator({ userAgent: "Mozilla/5.0 (Macintosh)", platform: "MacIntel", maxTouchPoints: 5 });
    const haptic = await load();
    haptic.tap();
    expect(created).toHaveLength(1);
  });
});
