/// <reference path="../pb_data/types.d.ts" />

// 啟動時依環境變數同步 users collection 的 Google OAuth2 設定。
// 缺少 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET 時關閉 OAuth2，前端會顯示「目前無法登入」。
onBootstrap((e) => {
  // 先完成 bootstrap（資料庫與內建 collection 就緒），再套用設定
  e.next();

  const clientId = $os.getenv("GOOGLE_CLIENT_ID");
  const clientSecret = $os.getenv("GOOGLE_CLIENT_SECRET");
  const enabled = !!clientId && !!clientSecret;

  const users = $app.findCollectionByNameOrId("users");
  users.passwordAuth.enabled = false;
  users.oauth2.enabled = enabled;
  users.oauth2.providers = enabled
    ? [{ name: "google", clientId: clientId, clientSecret: clientSecret }]
    : [];
  $app.save(users);
});
