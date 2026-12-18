/** 手動檢查更新的結果 */
export type UpdateCheckResult =
  /** 有新版本，已下載完成等待套用 */
  | "available"
  | "latest"
  | "offline"
  /** 沒有註冊 service worker（例如本機開發） */
  | "unsupported"
  | "error";

interface InstallingWorker {
  state: string;
  addEventListener(type: "statechange", listener: () => void): void;
  removeEventListener(type: "statechange", listener: () => void): void;
}

export interface CheckableRegistration {
  update(): Promise<unknown>;
  readonly waiting: unknown;
  readonly installing: InstallingWorker | null;
}

/** 等新版下載安裝完成的上限；超過就當作這次沒有結果 */
const INSTALL_TIMEOUT_MS = 20 * 1000;

/** 等 installing 的 worker 裝好（installed）或失敗（redundant） */
function waitForInstall(worker: InstallingWorker): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (worker.state === "installed" || worker.state === "redundant") done();
    };
    const timer = setTimeout(done, INSTALL_TIMEOUT_MS);
    worker.addEventListener("statechange", onChange);
    onChange();
  });
}

export async function checkForUpdate(
  registration: CheckableRegistration | undefined,
  online: boolean,
): Promise<UpdateCheckResult> {
  if (!registration) return "unsupported";
  if (!online) return "offline";

  try {
    await registration.update();
    if (registration.waiting) return "available";

    const installing = registration.installing;
    if (!installing) return "latest";

    // 伺服器上有新版，等它下載完才能告訴使用者「可以更新」
    await waitForInstall(installing);
    return registration.waiting ? "available" : "error";
  } catch {
    return "error";
  }
}
