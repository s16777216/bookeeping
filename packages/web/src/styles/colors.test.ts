import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "..");

function vueFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return vueFiles(full);
    return full.endsWith(".vue") ? [full] : [];
  });
}

/** 只取 <style> 區塊：<script> 裡的色碼是資料（例如節點色盤），不在此限 */
function styleOf(file: string): string {
  const source = fs.readFileSync(file, "utf8");
  return [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
}

const rel = (file: string) => path.relative(SRC, file).replace(/\\/g, "/");
const files = vueFiles(SRC);
const mainCss = fs.readFileSync(path.join(SRC, "styles/main.css"), "utf8");
const defined = new Set([...mainCss.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]));

describe("色彩使用規範", () => {
  it("樣式區塊不直接寫色碼或 rgb()，一律使用 main.css 的變數", () => {
    const offenders = files.flatMap((file) =>
      styleOf(file)
        .split("\n")
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => /#[0-9A-Fa-f]{3,8}\b|\brgba?\(/.test(line))
        .map(({ line }) => `${rel(file)}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it("引用的 CSS 變數都有在 main.css 定義，且不帶寫死的 fallback", () => {
    const undefinedVars: string[] = [];
    const withFallback: string[] = [];
    for (const file of files) {
      for (const [, name, fallback] of styleOf(file).matchAll(/var\((--[a-z0-9-]+)(,[^)]*)?\)/g)) {
        if (!defined.has(name)) undefinedVars.push(`${rel(file)}: ${name}`);
        if (fallback) withFallback.push(`${rel(file)}: ${name}${fallback}`);
      }
    }
    expect(undefinedVars).toEqual([]);
    expect(withFallback).toEqual([]);
  });

  it("main.css 定義的顏色變數都有被使用（避免留下沒人用的色票）", () => {
    const used = new Set(
      files.flatMap((file) => [...styleOf(file).matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1])),
    );
    // 同一檔內互相引用也算使用
    for (const [, name] of mainCss.matchAll(/var\((--[a-z0-9-]+)/g)) used.add(name);
    const unused = [...defined].filter((name) => !used.has(name));
    expect(unused).toEqual([]);
  });
});
