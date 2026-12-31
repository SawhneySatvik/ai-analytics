import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([".next/**", "public/app/**", "cli/dist/**", "next-env.d.ts", ".se/**", ".claude/**"]),
  ...next,
  ...typescript,
  { rules: { "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }] } },
  // Answers and logs are read back as whatever JSON they are.
  { files: ["test/**", "cli/test/**"], rules: { "@typescript-eslint/no-explicit-any": "off" } },
  {
    // The terminal keeps its state in refs on purpose: keys come in bunches, and each one has to
    // see what the last one did before anything is drawn. React Compiler, which these rules
    // prepare for, is not used.
    files: ["cli/src/ui/App.tsx"],
    rules: { "react-hooks/refs": "off", "react-hooks/set-state-in-effect": "off", "react-hooks/preserve-manual-memoization": "off" },
  },
  {
    // Not built by Next, so there is no next/link or next/image to use.
    files: ["src/web/**"],
    rules: {
      "@next/next/no-html-link-for-pages": "off",
      "@next/next/no-img-element": "off",
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name=/^use(Layout)?Effect$/] > ArrowFunctionExpression[expression=true]:not([body.operator='void'])",
          message: "React takes what an effect returns for its cleanup, and some browsers return a promise where others return nothing. Use a block.",
        },
      ],
    },
  },
]);
