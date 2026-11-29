import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import globals from "globals";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**", "test-results/**", "playwright-report/**", "**/next-env.d.ts", "brand/tools/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",             // request/DB row shapes are untyped by design in this codebase
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "no-eval": "error", "no-implied-eval": "error", "no-new-func": "error",
      "no-restricted-syntax": ["error", { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Untrusted content must be rendered as text." }],
      "prefer-const": "error", "eqeqeq": ["error", "smart"],
    },
  },
  { files: ["apps/web/**/*.{ts,tsx}"], languageOptions: { globals: { ...globals.browser, ...globals.node } }, plugins: { "react-hooks": reactHooks, "jsx-a11y": jsxA11y },
    rules: { ...reactHooks.configs.recommended.rules, ...jsxA11y.configs.recommended.rules, "react-hooks/exhaustive-deps": "warn", "jsx-a11y/no-autofocus": "off", "jsx-a11y/label-has-associated-control": ["error", { assert: "either", depth: 4 }] } },
  { files: ["apps/api/**/*.ts", "packages/**/*.ts", "e2e/**/*.ts", "*.ts", "*.mjs"], languageOptions: { globals: { ...globals.node } } },
  { files: ["apps/api/test/**/*.ts"], languageOptions: { globals: { ...globals.jest } } },
  // Tests often create fixtures only for their side effects (e.g. `const dj = await makeUser(...)`), so unused bindings are warnings there.
  { files: ["apps/api/test/**/*.ts", "e2e/**/*.ts"], rules: { "@typescript-eslint/no-unused-vars": "warn" } },
  { files: ["**/*.js", "**/*.cjs"], languageOptions: { globals: { ...globals.node } } },
  { files: ["apps/web/next.config.mjs"], languageOptions: { globals: { ...globals.node } } },
);
