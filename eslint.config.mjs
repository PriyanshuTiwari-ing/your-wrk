import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import jsxA11y from "eslint-plugin-jsx-a11y";
import noUnsanitized from "eslint-plugin-no-unsanitized";
import tseslint from "typescript-eslint";

const SOURCE = ["**/*.{ts,tsx,mts}"];

/** Where reading process.env is allowed. Everything else goes through env.ts. */
const PROCESS_ENV_ALLOWED = [
  "env.ts",
  "env.client.ts", // NEXT_PUBLIC_* must be read as literal process.env.X for Next to inline them
  "next.config.ts",
  "playwright.config.ts", // test runner config, outside the app bundle
  "drizzle.config.ts", // drizzle-kit CLI config: runs outside the app and cannot use env.ts (it needs every variable)
  ".claude/hooks/**", // Claude Code hook scripts read CLAUDE_PROJECT_DIR; not part of the app
  "tests/unit/**", // unit tests set the environment before importing env.ts
];

const MOTION_IMPORT = {
  name: "motion/react",
  importNames: ["motion"],
  message: "Use the lightweight `m` component from motion/react-m (LazyMotion).",
};

const APP_DB_MESSAGE =
  "appDb runs queries as the login role, which has no privileges by design. Use withTx() or appDbForHealth() from @/server/db/tx. Only server/db/tx.ts may import appDb.";

const NO_IO_IN_TX_MESSAGE =
  "No network calls (fetch, email) inside a withTx callback: they hold a connection and a transaction open while they wait. Do the I/O before or after withTx.";

/**
 * Import sources that must never reach the browser: the server directory (except errors.ts and result.ts, which hold no secrets and
 * are meant for client code to import), the server-only environment, the server-only marker package, and the lib/ re-exports
 * of server code. `\x2F` is a slash: esquery regex literals cannot contain a bare one.
 */
const SERVER_ONLY_SOURCE =
  "^(@\\x2Fserver(?!\\x2F(errors|result)$)(\\x2F|$)|@\\x2Fenv$|(\\.\\.?\\x2F)+env$|server-only$|@\\x2Flib\\x2F(redis|security\\x2F|contact\\x2F|telemetry\\x2F(collect|salt|server-timing))|(\\.\\.?\\x2F)+(.*\\x2F)?server\\x2F)";
const CLIENT_BOUNDARY_MESSAGE =
  "Server code must not reach the browser: this file ships to it. Call a Server Action or a route handler instead, or import types with `import type`.";

/** A runtime import (not `import type`) of server-only code, anywhere in the file. */
const serverImports = (within = "") =>
  ["ImportDeclaration[importKind!='type']", "ImportExpression"].map((node) => ({
    selector: `${within}${node}[source.value=/${SERVER_ONLY_SOURCE}/]`,
    message: CLIENT_BOUNDARY_MESSAGE,
  }));

const BASE_SYNTAX = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: "Raw HTML is only allowed in components/seo/json-ld.tsx, where JSON is escaped.",
  },
  // SQL goes through Drizzle with bound parameters. sql.raw splices text into the query: an injection sink.
  {
    selector: "MemberExpression[object.name='sql'][property.name='raw']",
    message: "sql.raw is banned: it puts text into the query. Use the query builder or sql`...${value}` (bound parameters).",
  },
  // Renaming the import would hide sql.raw from the selector above.
  {
    selector: "ImportDeclaration[source.value=/^drizzle-orm/] > ImportSpecifier[imported.name='sql'][local.name!='sql']",
    message: "Import `sql` from drizzle-orm without renaming it, so the sql.raw ban can see it.",
  },
  // Direct calls only: a helper that fetches on the callback's behalf is not caught here.
  {
    selector: "CallExpression[callee.name='withTx'] CallExpression[callee.name=/^(fetch|send[A-Z].*)$/]",
    message: NO_IO_IN_TX_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.name='withTx'] CallExpression[callee.object.name='globalThis'][callee.property.name='fetch']",
    message: NO_IO_IN_TX_MESSAGE,
  },
];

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
  // node:test's describe/it return promises that the runner itself awaits. Only those files: Vitest tests
  // (*.test.ts) and everything else keep the rule, so a forgotten await in a test is an error.
  { files: ["tests/unit/**/*.unit.ts"], rules: { "@typescript-eslint/no-floating-promises": "off" } },
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": ["error", ...BASE_SYNTAX, ...serverImports("Program:has(> ExpressionStatement[directive='use client']) ")],
      "no-restricted-imports": [
        "error",
        {
          paths: [MOTION_IMPORT],
          // Matches @/server/db/client and any relative path to the same module.
          patterns: [{ group: ["**/db/client", "./client"], importNames: ["appDb"], message: APP_DB_MESSAGE }],
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read configuration from env.ts (getEnv()). process.env is only allowed in env.ts, env.client.ts, next.config.ts, scripts and the test and tooling files listed above.",
        },
      ],
    },
  },
  // UI and the code client forms share never import server code, whether or not the file says "use client".
  {
    files: ["components/**/*.{ts,tsx}", "shared/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...BASE_SYNTAX, ...serverImports()] },
  },
  {
    files: ["components/seo/json-ld.tsx"],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: PROCESS_ENV_ALLOWED,
    rules: { "no-restricted-properties": "off" },
  },
  // The transaction helper is the one legitimate importer of appDb; tests of the db layer may import it too.
  // Re-declare the motion restriction, because a rule's options replace the earlier ones rather than merge.
  {
    files: ["server/db/tx.ts", "tests/**/*.{ts,mts}"],
    rules: { "no-restricted-imports": ["error", { paths: [MOTION_IMPORT] }] },
  },
  // Backend logging goes through server/log/logger.ts, which redacts email, token, cookie and similar keys.
  // console.* would bypass the redaction. (scripts/** are CLIs and may print.)
  {
    files: ["server/**/*.{ts,tsx,mts}", "app/api/**/*.{ts,tsx,mts}"],
    ignores: ["server/log/**"],
    rules: { "no-console": "error" },
  },
  // Backend code reads configuration only through getEnv(). env.ts and scripts/** are outside
  // server/**, so they stay allowed.
  {
    files: ["server/**/*.{ts,tsx,mts}"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Use getEnv()" },
      ],
    },
  },
]);
