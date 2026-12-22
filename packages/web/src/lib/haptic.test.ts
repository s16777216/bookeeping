import { afterEach, describe, expect, it, vi } from "vitest";
import { haptic } from "./haptic";

const original = Object.getOwnPropertyDescriptor(navigator, "vibrate");

afterEach(() => {
  if (original) Object.defineProperty(navigator, "vibrate", original);
  else delete (navigator as { vibrate?: unknown }).vibrate;
});

describe("haptic", () => {
  it("支援時呼叫 navigator.vibrate", () => {
    const spy = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", { value: spy, configurable: true });
    haptic.tap();
    haptic.success();
    haptic.warn();
    expect(spy.mock.calls).toEqual([[10], [[20, 40, 20]], [40]]);
  });

  it("不支援時（如 iOS）不報錯", () => {
    delete (navigator as { vibrate?: unknown }).vibrate;
    expect(() => haptic.tap()).not.toThrow();
  });

  it("vibrate 丟錯時被吞掉", () => {
    Object.defineProperty(navigator, "vibrate", {
      value: () => {
        throw new Error("blocked");
      },
      configurable: true,
    });
    expect(() => haptic.success()).not.toThrow();
  });
});
