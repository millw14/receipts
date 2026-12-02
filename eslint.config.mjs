import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * The GSAP / three / lenis boundary, at author time (BUILD-PLAN §1 rule 12).
 *
 * The build check in `scripts/check-boundary.mjs` proves the app routes ship
 * none of these bytes; this proves nobody wrote the import in the first place.
 * Two halves of one rule: the build check is the one that cannot be argued
 * with, and this is the one that fails in the editor instead of twenty minutes
 * later.
 *
 * `src/design/**` is in scope deliberately. It is React + CSS (+ `motion`) with
 * no gsap, three or lenis at all (DESIGN §5, BUILD-PLAN §1 rule 5): that is why
 * `tokens.ts` exports bezier ARRAYS and `src/intro/eases.ts` is the only file
 * that ever registers a `CustomEase` from them.
 */
const STAGE_ONLY = {
  "no-restricted-imports": [
    "error",
    {
      paths: [
        { name: "gsap", message: "gsap is stage-only: src/stage/**, src/intro/**, src/app/(dev)/**." },
        { name: "@gsap/react", message: "gsap is stage-only." },
        { name: "three", message: "three is stage-only." },
        { name: "lenis", message: "lenis is stage-only." },
      ],
      patterns: [
        {
          group: ["gsap/*", "@gsap/react/*", "three/*", "lenis/*"],
          message: "Stage-only dependency. Move the helper into src/intro/fx/*.",
        },
        {
          group: ["@/stage/*", "@/stage", "@/intro/*", "@/intro"],
          message: "App and design code must not import the stage. Import from @/design/tokens instead.",
        },
      ],
    },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    files: ["src/components/**/*.{ts,tsx}", "src/app/(app)/**/*.{ts,tsx}", "src/design/**/*.{ts,tsx}"],
    rules: STAGE_ONLY,
  },
  {
    files: ["src/design/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/consistent-type-imports": ["error", { prefer: "type-imports" }] },
  },
]);

export default eslintConfig;
