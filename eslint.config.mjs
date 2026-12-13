import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import tseslint from "typescript-eslint";

import { readFileSync } from "node:fs";

const REVIEWED_PATHS = JSON.parse(
  readFileSync(new URL("./review-scope.json", import.meta.url), "utf8"),
).reviewedPaths;

// Strict rules for the reviewed scope (review-scope.json, docs/tool-review-checklist.md).
const strictRules = {
  "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
  "max-lines-per-function": ["error", { max: 50, skipBlankLines: true, skipComments: true }],
  complexity: ["error", 10],
  "max-depth": ["error", 3],
  "max-params": ["error", 3],
  "no-console": "error",
  eqeqeq: ["error", "smart"],
  "@typescript-eslint/no-explicit-any": "error",
  "@typescript-eslint/no-non-null-assertion": "error",
  "@typescript-eslint/no-unused-vars": [
    "error",
    { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
  ],
  "@typescript-eslint/naming-convention": [
    "error",
    { selector: "default", format: ["camelCase"], leadingUnderscore: "allow" },
    {
      selector: "variable",
      modifiers: ["const"],
      format: ["camelCase", "UPPER_CASE"],
      leadingUnderscore: "allow",
    },
    { selector: "import", format: ["camelCase", "PascalCase"] },
    { selector: "typeLike", format: ["PascalCase"] },
    { selector: "enumMember", format: ["PascalCase", "UPPER_CASE"] },
    // Property names follow the wire format they describe (JSON Schema, Anthropic `input_schema`, ...);
    // tool parameters are checked by tests/tools/generic-contract.test.ts.
    { selector: ["objectLiteralProperty", "typeProperty"], format: null },
  ],
};

const strictScope = [
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
].map((config) => ({ ...config, files: REVIEWED_PATHS }));

export default [
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2020,
        sourceType: "module",
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "off",
      "no-console": "warn",
      // "smart" allows the idiomatic `x != null` (matches both null and
      // undefined). Strict mode forces `x !== null && x !== undefined`,
      // which is verbose without adding safety. All other loose-equality
      // uses still error.
      eqeqeq: ["error", "smart"],
      "no-eval": "error",
      "no-implied-eval": "error",
    },
  },
  {
    // The public core must never depend on ops code (src/ops/**): the public
    // package is extracted by copying everything outside src/ops.
    files: ["src/**/*.ts"],
    ignores: ["src/ops/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/ops", "**/ops/**"],
              message:
                "Core code must not import from src/ops. Inject what you need from the ops side instead (see StoredFlightLoader).",
            },
          ],
        },
      ],
    },
  },
  ...strictScope,
  {
    files: REVIEWED_PATHS,
    languageOptions: {
      parserOptions: {
        // Same types as `npm run typecheck:strict` (noUncheckedIndexedAccess), so the index guards
        // that check requires do not read as unnecessary conditions here.
        project: ["./tsconfig.strict.json"],
        tsconfigRootDir: new URL(".", import.meta.url).pathname,
      },
    },
    rules: strictRules,
  },
  {
    ignores: [
      "dist/**",
      "tests/**",
      "*.config.*",
      // Generated data files: large enough to OOM ESLint, and not source code.
      "src/data/airway-graph.ts",
      "src/data/waypoints.ts",
      "src/data/airports.ts",
      "src/data/countries.ts",
    ],
  },
];
