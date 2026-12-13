import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import jsxA11y from "eslint-plugin-jsx-a11y";
import noUnsanitized from "eslint-plugin-no-unsanitized";
import tseslint from "typescript-eslint";

const SOURCE = ["**/*.{ts,tsx,mts}"];

/** Where reading process.env is allowed. Everything else goes through env.ts. */
const PROCESS_ENV_ALLOWED = [
  "env.ts",
  "next.config.ts",
  "instrumentation.ts", // NEXT_RUNTIME is set by Next itself, not by us
  "lib/security/**",
  "lib/telemetry/**",
  "app/api/**",
  "playwright.config.ts", // test runner config, outside the app bundle
  "scripts/**", // CLI tools run by hand, outside the app bundle
];

/** Raw HTML is allowed in exactly one file (see the override below). */
const HTML_SINK = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message: "Raw HTML is only allowed in components/seo/json-ld.tsx, where JSON is escaped.",
};

/** sql.raw() splices a string into the query text. The allowlist is empty: use bound parameters. */
const SQL_RAW = {
  selector:
    "MemberExpression[object.name='sql'][property.name='raw'], MemberExpression[object.name='sql'][computed=true][property.value='raw']",
  message: "sql.raw is banned (SQL injection). Use sql`...${value}` with bound parameters or the query builder.",
};

export default defineConfig([
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "playwright-report/**", "test-results/**", ".lighthouseci/**"]),

  ...nextVitals, // @next/next + react + react-hooks + jsx-a11y plugin, core-web-vitals severity

  // Type-aware strict rules for TypeScript only.
  ...tseslint.configs.strictTypeChecked.map((config) => ({ ...config, files: SOURCE })),
  {
    files: SOURCE,
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
  { files: ["**/*.{js,mjs,cjs}"], ...tseslint.configs.disableTypeChecked },

  // The plugin itself is registered by eslint-config-next; only its strict rule set is added here.
  {
    rules: {
      ...jsxA11y.flatConfigs.strict.rules,
      // Explicit role="list" on a styled list is deliberate: Safari/VoiceOver drops list
      // semantics from lists with list-style: none, and the role restores them.
      "jsx-a11y/no-redundant-roles": ["error", { ul: ["list"], ol: ["list"], nav: ["navigation"] }],
    },
  },
  noUnsanitized.configs.recommended,

  {
    files: SOURCE,
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-floating-promises": "error",
      // Numbers in template literals are safe (SVG paths, sizes); everything else stays banned.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": ["error", HTML_SINK, SQL_RAW],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "motion/react",
              importNames: ["motion"],
              message: "Use the lightweight `m` component from motion/react-m (LazyMotion).",
            },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read configuration from env.ts. process.env is only allowed in env.ts, next.config.ts, lib/security, lib/telemetry and app/api.",
        },
      ],
    },
  },
  {
    // Server code logs through lib/log/logger.ts (redacted JSON, request ids), never the console.
    files: ["lib/**/*.ts", "app/api/**/*.ts", "proxy.ts", "env.ts"],
    rules: { "no-console": "error" },
  },
  {
    files: ["components/seo/json-ld.tsx"],
    rules: { "no-restricted-syntax": ["error", SQL_RAW] }, // HTML_SINK is the one exemption; SQL_RAW has none
  },
  {
    files: PROCESS_ENV_ALLOWED,
    rules: { "no-restricted-properties": "off" },
  },
]);
