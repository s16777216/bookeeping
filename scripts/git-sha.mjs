// 直接解析 .git 取得 HEAD 的短 SHA（建置映像裡沒有 git 指令）。
// 用法：node scripts/git-sha.mjs [repo 根目錄]；讀不到時輸出 dev，不讓建置失敗。
import { readFileSync } from "node:fs";
import path from "node:path";

function readHeadSha(root) {
  const git = (file) => readFileSync(path.join(root, ".git", file), "utf8").trim();
  const head = git("HEAD");
  if (!head.startsWith("ref: ")) return head; // detached HEAD

  const ref = head.slice("ref: ".length);
  try {
    return git(ref);
  } catch {
    // ref 可能已被打包進 packed-refs
    const line = git("packed-refs")
      .split("\n")
      .find((l) => l.trim().endsWith(` ${ref}`));
    return line?.split(" ")[0] ?? "";
  }
}

let sha = "";
try {
  sha = readHeadSha(process.argv[2] ?? ".");
} catch {
  // 沒有 .git（例如下載壓縮檔建置）
}
console.log(/^[0-9a-f]{40}/.test(sha) ? sha.slice(0, 7) : "dev");
