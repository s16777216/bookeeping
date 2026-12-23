import { afterEach, describe, expect, it, vi } from "vitest";
import { haptic } from "./haptic";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("haptic", () => {
  it("支援時呼叫 navigator.vibrate", () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal("navigator", { vibrate });
    haptic.tap();
    haptic.success();
    haptic.warn();
    expect(vibrate.mock.calls).toEqual([[10], [[20, 40, 20]], [40]]);
  });

  it("vibrate 丟錯時被吞掉", () => {
    vi.stubGlobal("navigator", {
      vibrate: () => {
        throw new Error("blocked");
      },
    });
    expect(() => haptic.success()).not.toThrow();
  });

  it("不支援時（如 iOS）不報錯", () => {
    vi.stubGlobal("navigator", {});
    expect(() => haptic.tap()).not.toThrow();
  });
});
