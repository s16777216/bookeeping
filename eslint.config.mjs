import globals from "globals";
import tseslint from "typescript-eslint";
import pluginVue from "eslint-plugin-vue";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "packages/pocketbase/**", // PocketBase JSVM 環境（全域變數不同），另以 node --check 檢查語法
      "packages/web/dev-dist/**",
      "wireframes/**",
      "openspec/**",
    ],
  },
  ...tseslint.configs.recommended,
  ...pluginVue.configs["flat/essential"],
  {
    files: ["**/*.vue"],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    files: ["packages/web/**/*.{ts,vue}"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["packages/server/**/*.ts", "**/*.config.{js,ts}"],
    languageOptions: { globals: globals.node },
  },
);
