// 由 proxy.pb.js 以 require 載入（檔名不是 *.pb.js，不會被當成 hook 自動執行）。
// PocketBase 的 handler 在獨立環境執行，無法存取外層變數，所以共用邏輯放在模組裡。

// 只允許安全的路徑字元，並拒絕 "." / ".." 區段，避免改變實際打到的 /internal 路由
const SAFE_PATH = /^[A-Za-z0-9_~\-][A-Za-z0-9._~\-]*(\/[A-Za-z0-9_~\-][A-Za-z0-9._~\-]*)*$/;

function isSafePath(path) {
  if (!SAFE_PATH.test(path)) return false;
  return path.split("/").every((seg) => seg !== "." && seg !== "..");
}

module.exports = {
  forward(e) {
    const method = e.request.method;
    const base = $os.getenv("HONO_URL") || "http://hono:3000";
    const subPath = e.request.pathValue("path");
    const query = e.request.url.rawQuery;

    if (!isSafePath(subPath)) {
      return e.json(400, { error: "Invalid path" });
    }

    const options = {
      url: base + "/internal/" + subPath + (query ? "?" + query : ""),
      method: method,
      headers: {
        "X-Webhook-Secret": $os.getenv("INTERNAL_SECRET"),
        // 有登入即帶入 ID，未登入為空字串；是否需要登入由 Hono 依路由決定
        "X-User-Id": e.auth ? e.auth.id : "",
      },
      timeout: 15,
    };

    if (method !== "GET" && method !== "DELETE") {
      // 直接轉送原始 body；目前只支援 JSON（multipart 等格式會遺失內容，故明確拒絕）
      const contentType = (e.request.header.get("Content-Type") || "").toLowerCase();
      const raw = toString(e.request.body);
      if (raw !== "") {
        if (contentType.indexOf("application/json") !== 0) {
          return e.json(415, { error: "Only application/json is supported" });
        }
        options.body = raw;
        options.headers["Content-Type"] = "application/json";
      }
    }

    let res;
    try {
      res = $http.send(options);
    } catch (err) {
      const message = String(err);
      $app.logger().error("hono proxy request failed", "method", method, "path", subPath, "error", message);
      const timedOut = /timeout|deadline/i.test(message);
      return e.json(timedOut ? 504 : 502, { error: timedOut ? "Gateway timeout" : "Bad gateway" });
    }

    // 204 / 304 不可帶 body
    if (res.statusCode === 204 || res.statusCode === 304) {
      return e.noContent(res.statusCode);
    }
    // Hono 的非 JSON 回應（例如未知路由的 404 文字）res.json 會是 null
    return e.json(res.statusCode, res.json === null ? { error: "Request failed" } : res.json);
  },
};
