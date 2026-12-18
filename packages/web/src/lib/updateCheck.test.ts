import { afterEach, describe, expect, it, vi } from "vitest";
import { checkForUpdate, type CheckableRegistration } from "./updateCheck";

function worker(state = "installing") {
  const target = new EventTarget();
  return Object.assign(target, { state }) as unknown as NonNullable<CheckableRegistration["installing"]> & {
    state: string;
    dispatchEvent(e: Event): boolean;
  };
}

function registration(overrides: Partial<{ waiting: unknown; installing: ReturnType<typeof worker> | null; update: () => Promise<unknown> }> = {}) {
  return { update: vi.fn(async () => {}), waiting: null, installing: null, ...overrides } as CheckableRegistration;
}

describe("checkForUpdate", () => {
  afterEach(() => vi.useRealTimers());

  it("沒有 service worker 時回報不支援", async () => {
    expect(await checkForUpdate(undefined, true)).toBe("unsupported");
  });

  it("離線時不發出檢查", async () => {
    const reg = registration();
    expect(await checkForUpdate(reg, false)).toBe("offline");
    expect(reg.update).not.toHaveBeenCalled();
  });

  it("沒有新版：已是最新", async () => {
    expect(await checkForUpdate(registration(), true)).toBe("latest");
  });

  it("新版已在等待中：有新版", async () => {
    expect(await checkForUpdate(registration({ waiting: {} }), true)).toBe("available");
  });

  it("新版下載中：等裝好才回報有新版", async () => {
    const installing = worker();
    const reg = registration({ installing });
    const result = checkForUpdate(reg, true);
    await Promise.resolve();
    (reg as { waiting: unknown }).waiting = {};
    installing.state = "installed";
    installing.dispatchEvent(new Event("statechange"));
    expect(await result).toBe("available");
  });

  it("新版安裝失敗：回報錯誤", async () => {
    const installing = worker();
    const result = checkForUpdate(registration({ installing }), true);
    await Promise.resolve();
    installing.state = "redundant";
    installing.dispatchEvent(new Event("statechange"));
    expect(await result).toBe("error");
  });

  it("新版遲遲裝不好：逾時回報錯誤", async () => {
    vi.useFakeTimers();
    const result = checkForUpdate(registration({ installing: worker() }), true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toBe("error");
  });

  it("檢查本身失敗：回報錯誤", async () => {
    const reg = registration({ update: async () => { throw new Error("boom"); } });
    expect(await checkForUpdate(reg, true)).toBe("error");
  });
});
