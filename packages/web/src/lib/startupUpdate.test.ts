import { afterEach, describe, expect, it, vi } from "vitest";
import { applyUpdateOnLaunch, type StartupUpdateEnv } from "./startupUpdate";

function setup({ waiting = true, controlled = true, takesOver = true, last = "" } = {}) {
  const target = new EventTarget();
  const postMessage = vi.fn(() => {
    if (takesOver) target.dispatchEvent(new Event("controllerchange"));
  });
  const serviceWorker = Object.assign(target, {
    controller: controlled ? {} : null,
    getRegistration: vi.fn(async () => ({ waiting: waiting ? { postMessage } : null })),
  }) as unknown as ServiceWorkerContainer;
  const env: StartupUpdateEnv = {
    serviceWorker,
    storage: { getItem: () => last || null, setItem: vi.fn() },
    reload: vi.fn(),
    now: () => 1_000_000,
  };
  return { env, postMessage, target, onApplying: vi.fn() };
}

describe("applyUpdateOnLaunch", () => {
  afterEach(() => vi.useRealTimers());

  it("有等待中的新版就套用並重新載入", async () => {
    const t = setup();
    expect(await applyUpdateOnLaunch(t.env, t.onApplying)).toBe(true);
    expect(t.onApplying).toHaveBeenCalled();
    expect(t.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(t.env.reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["沒有等待中的新版", { waiting: false }],
    ["第一次安裝", { controlled: false }],
    ["剛嘗試過", { last: "999000" }],
  ])("%s：直接進入 app", async (_name, options) => {
    const t = setup(options);
    expect(await applyUpdateOnLaunch(t.env, t.onApplying)).toBe(false);
    expect(t.onApplying).not.toHaveBeenCalled();
    expect(t.env.reload).not.toHaveBeenCalled();
  });

  it("新版沒接手時逾時放棄，之後也不再重新載入", async () => {
    vi.useFakeTimers();
    const t = setup({ takesOver: false });
    const result = applyUpdateOnLaunch(t.env, t.onApplying);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toBe(false);
    t.target.dispatchEvent(new Event("controllerchange"));
    expect(t.env.reload).not.toHaveBeenCalled();
  });
});
