import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

// Editor chrome must use --chrome-* tokens, never the customer site theme. Shared by
// the editor/ui token block and the editor field-control block below (which overrides
// no-restricted-syntax for its files, so it must re-include these).
const CHROME_TOKEN_SELECTORS = [
  {
    selector:
      "Literal[value=/(?<![-\\w])(bg-primary|text-primary|bg-secondary|text-secondary|bg-accent|shadow-card)(?![-\\w])/]",
    message:
      "Editor chrome must use --chrome-* tokens, not the customer site theme (bg-primary/text-primary/bg-secondary/bg-accent/shadow-card). See src/chrome.css.",
  },
  {
    selector:
      "TemplateElement[value.raw=/(?<![-\\w])(bg-primary|text-primary|bg-secondary|text-secondary|bg-accent|shadow-card)(?![-\\w])/]",
    message:
      "Editor chrome must use --chrome-* tokens, not the customer site theme (bg-primary/text-primary/bg-secondary/bg-accent/shadow-card). See src/chrome.css.",
  },
];

// ── Module boundary: what the browser bundle may pull out of shared/ ──────────
// `shared/` holds code used by BOTH the Vite client and the Node server. Only the
// pure, dependency-free modules are safe to bundle for the browser and for the
// exported static sites; the rest (e.g. shared/r2-media, which drags in @aws-sdk
// and reads process.env) would either break the export or leak server config into
// client JS. Allow-list style: everything under @shared/* is banned except the
// vetted modules listed below. Re-included by every later block that overrides
// no-restricted-imports for files inside src/ (flat config REPLACES, not merges).
const SHARED_BANNED_MESSAGE =
  "are browser/export-safe (pure, dependency-free). Other shared/ modules are server-only (e.g. @shared/r2-media pulls @aws-sdk + process.env into the client bundle) — move the pure part into an allowed module or call the server.";
const sharedImportPatterns = (modules, extra = "") => [
  {
    group: ["@shared/*", ...modules.map((name) => `!@shared/${name}`)],
    message: `Only ${modules.map((name) => `@shared/${name}`).join(", ")} ${SHARED_BANNED_MESSAGE}${extra}`,
  },
];
// Editor/client code (all of src/): the vetted pure modules.
const EDITOR_SHARED_MODULES = [
  "announcement-kinds", "app-backend", "app-identity", "app-plugins", "base64url", "bueno-classes", "color-tokens", "css-color",
  "draft-fields", "html-escape", "image-variants", "localized", "page-adapter", "page-normalization", "page-visibility", "page-ydoc", "plain-text", "record", "reminder-plan",
  "save-full-page-payload", "search-setup", "section-enums", "seo-score", "session-reminders", "store-catalog", "sw-messages", "ticket-store", "uuid",
  "visibility-report", "visibility-steps", "website-url",
];
// Public/exported zone: EXACTLY the shared modules the export ships
// (EXPORT_MANIFEST.sharedRegistryFiles, server/worker/config/export-manifest.ts). A
// public file importing any other @shared/* module would pass lint and only break the
// export build. Equality with the manifest is asserted by
// server/worker/config/__tests__/export-shared-allowlist.test.ts — change both together.
const EXPORT_SHARED_MODULES = [
  "announcement-kinds", "app-backend", "app-identity", "app-plugins", "base64url", "bueno-classes", "color-tokens", "css-color",
  "html-escape", "image-variants", "localized", "page-visibility", "plain-text", "record", "reminder-plan", "session-reminders", "store-catalog", "sw-messages", "uuid", "website-url",
];
const SHARED_IMPORT_PATTERNS = sharedImportPatterns(EDITOR_SHARED_MODULES);
const PUBLIC_SHARED_IMPORT_PATTERNS = sharedImportPatterns(
  EXPORT_SHARED_MODULES,
  " The public zone is limited to what the export ships (EXPORT_MANIFEST.sharedRegistryFiles).",
);

// ── Module boundary: keep public/exported code free of editor & server deps ────
// Everything under components/public, lib/public, hooks/public and
// components/shared is copied verbatim into generated customer sites, which have
// no editor store, no Supabase session and no query client. Importing any of these
// there either breaks the static export or ships editor/server code to visitors.
const PUBLIC_BOUNDARY_MESSAGE =
  "Public/exported code must stay free of editor, store and server-only dependencies (see AGENTS.md)";
const PUBLIC_BOUNDARY_PATTERNS = [
  {
    group: [
      "@/store",
      "@/store/*",
      "@/lib/editor",
      "@/lib/editor/*",
      "@/hooks/editor",
      "@/hooks/editor/*",
      "@/components/editor",
      "@/components/editor/*",
      "@/lib/supabase",
      "@/lib/supabase/*",
      "@supabase/*",
      "zustand",
      "zustand/*",
      "zundo",
      "immer",
      "@tanstack/*",
    ],
    message: PUBLIC_BOUNDARY_MESSAGE,
  },
];

export default tseslint.config(
  { ignores: ["local-exports/**", ".local-exports/**", "dist", "server-dist", "node_modules", "coverage", ".context", ".railway/**", "eslint.config.js", "i18next-parser.config.js", ".size-limit.cjs", ".size-limit.export.cjs", ".size-export/**", "server/start-all.mjs", "scripts/archive/**"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...compat.extends("plugin:security/recommended-legacy"),
  {
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser },
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.js"],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Dev-only Vite fast-refresh hint. This codebase intentionally colocates a
      // hook or cva variant map with its component (React contexts export their
      // `useX` hook; shadcn ui primitives export `xVariants`), so the rule only
      // produces noise here — off. Correctness/runtime is unaffected.
      "react-refresh/only-export-components": "off",
      // eslint-plugin-security heuristics that are false-positive-only for this
      // codebase and generate hundreds of warnings on trusted internal code:
      //  - detect-object-injection flags every `obj[key]` access (state stores,
      //    adapters, i18n maps) where keys are internal, never attacker-controlled.
      //  - detect-non-literal-fs-filename flags the export/worker/scripts code
      //    that legitimately reads/writes computed paths during a build.
      // The remaining security rules (detect-unsafe-regex, detect-non-literal-regexp,
      // detect-eval, …) stay ON and are handled at the call site.
      "security/detect-object-injection": "off",
      "security/detect-non-literal-fs-filename": "off",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": "error",
      "no-eval": "error",
      "no-implied-eval": "error",
    },
  },
  {
    files: ["server/**/*.ts"],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      // Server logging goes through the shared structured pino logger
      // (server/shared/logger.ts via getLogger()), never raw console — keeps
      // every line JSON + request/job-correlated. Enforced so regressions fail
      // CI. The logger module itself uses pino (not console); start-all.mjs is a
      // pre-logger process supervisor and is globally ignored above.
      "no-console": "error",
    },
  },
  {
    files: ["src/**/__tests__/**/*.{ts,tsx}", "src/**/*.test.{ts,tsx}", "src/**/*.spec.{ts,tsx}", "src/test/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
      // Tests narrow optionals defensively (tsc wants `?.`; this rule then
      // flags the chain as unnecessary) and declare async mock methods with
      // no await — both idiomatic in tests, noisy to enforce.
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/require-await": "off",
      // Tests spy on console (e.g. logger tests).
      "no-console": "off",
    },
  },
  {
    // Server tests mock Express middleware and SDK internals (Supabase, S3,
    // pg-boss, Resend) where precise typing adds noise without value, so the
    // unsafe/any family is relaxed here (the source they exercise stays strict).
    files: ["server/**/__tests__/**/*.ts", "server/**/*.test.ts", "server/**/*.spec.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
      // Same test-idiom relaxations as the src test block above.
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/require-await": "off",
    },
  },
  // ── Module boundaries (A): client code may only use the vetted shared/ modules ──
  // Applies to all of src/ (tests included — a test that imports a server-only
  // shared module is the same boundary break). Blocks below that also set
  // no-restricted-imports for src/ files must spread SHARED_IMPORT_PATTERNS back in.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...SHARED_IMPORT_PATTERNS] }],
    },
  },
  // ── Browser storage goes through src/lib/storage.ts ──────────────────────────
  // Bare localStorage/sessionStorage throws in Safari private mode / blocked-storage
  // contexts and each caller used to re-invent the try/catch. Use browserStorage(),
  // browserSessionStorage(), readStorageString/Result, writeStorageString,
  // removeStorageItem, removeStorageItemsWithPrefix, getStorageItem/setStorageItem.
  // Only the helper itself and tests (which stub storage) may touch the globals.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/lib/storage.ts",
      "src/test/**",
      "**/__tests__/**",
      "**/*.test.{ts,tsx}",
      "**/*.spec.{ts,tsx}",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: "Use the guarded helpers in @/lib/storage (browserStorage, readStorageString, writeStorageString, ...)." },
        { name: "sessionStorage", message: "Use browserSessionStorage() and the guarded helpers in @/lib/storage." },
      ],
      "no-restricted-properties": [
        "error",
        ...["window", "globalThis", "self"].flatMap((object) => [
          { object, property: "localStorage", message: "Use the guarded helpers in @/lib/storage." },
          { object, property: "sessionStorage", message: "Use browserSessionStorage() and the guarded helpers in @/lib/storage." },
        ]),
      ],
    },
  },
  // ── Module boundaries (B): public/exported zones stay export-safe ─────────────
  // Tests are excluded (like the token blocks above): they legitimately import the
  // editor-side adapters to assert round-trips.
  {
    files: [
      "src/components/public/**/*.{ts,tsx}",
      "src/lib/public/**/*.{ts,tsx}",
      "src/hooks/public/**/*.{ts,tsx}",
      "src/components/shared/**/*.{ts,tsx}",
    ],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...PUBLIC_SHARED_IMPORT_PATTERNS, ...PUBLIC_BOUNDARY_PATTERNS] },
      ],
    },
  },
  // ── Editor Chrome Design System: keep the two token layers apart ────────────
  // Layer A (editor chrome) uses `--chrome-*` (src/chrome.css); Layer B (the
  // customer site theme) uses `--primary/--secondary/--accent/shadow-card`. A
  // chrome control must never read a site token, and exported/public code must
  // never read a chrome token (it doesn't exist outside [data-editor]). The
  // lookahead keeps `*-foreground` variants (e.g. text-primary-foreground) legal.
  {
    files: ["src/components/editor/**/*.{ts,tsx}", "src/components/ui/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      // ERROR: the entire editor chrome is migrated to --chrome-* tokens, so a
      // site token here is a real layer violation (blocked at CI). If a control
      // must render the customer's own theme colour, keep the site token and add
      // `// eslint-disable-next-line no-restricted-syntax -- <why>` on that line.
      "no-restricted-syntax": ["error", ...CHROME_TOKEN_SELECTORS],
    },
  },
  {
    files: ["src/components/public/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      // ERROR: public/exported components ship to customer sites where --chrome-*
      // is undefined, so they must never reference a chrome token.
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/-chrome(-|\\b)/]",
          message:
            "Public/exported code must not use --chrome-* editor tokens (they don't exist outside the editor). Use the site theme tokens instead.",
        },
        {
          selector: "TemplateElement[value.raw=/-chrome(-|\\b)/]",
          message:
            "Public/exported code must not use --chrome-* editor tokens (they don't exist outside the editor). Use the site theme tokens instead.",
        },
      ],
    },
  },
  // ── Editor disclosure: converge on the shared disclosure kit ─────────────────
  // The sidebar's disclosure is PanelGroup/PanelList (single-open cards) or, for
  // stacking groups inside a panel body, PanelDivision (multi-open, flat). Raw
  // ui/accordion + ui/collapsible are not it. This is at `error`: C-D2 migrated the
  // last two importers (HeroSectionEditor, EnhancedGalleryEditor) to PanelDivision,
  // so no editor code needs the raw primitives anymore. Public code (e.g.
  // sections/InfoSection.tsx's FAQ) may still use ui/accordion — it's not in this
  // scope. Uses no-restricted-IMPORTS so it doesn't collide with the
  // no-restricted-SYNTAX token rule that also targets editor files.
  {
    files: ["src/components/editor/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            // Re-included: this block replaces the src/** shared-module boundary
            // (A) for editor files, so the allow-list has to be repeated here.
            ...SHARED_IMPORT_PATTERNS,
            {
              group: [
                "@/components/ui/accordion",
                "@/components/ui/collapsible",
                "**/ui/accordion",
                "**/ui/collapsible",
              ],
              message:
                "Editor sidebar disclosure is PanelGroup/PanelList (single-open) or PanelDivision (multi-open), not ui/accordion or ui/collapsible. See docs/editor-chrome-panel-system.md (§2).",
            },
          ],
        },
      ],
    },
  },
  // ── Editor field controls: use the field-model wrappers, not raw native inputs ──
  // date → DateBox/DatePair, range → ChromeSlider, colour → ColorField. Scoped to
  // editor/** EXCEPT shared/ (where those wrappers legitimately host the native
  // <input>). This block overrides no-restricted-syntax for the files it matches, so
  // it re-includes the chrome-token selectors. See docs/editor-chrome-control-set.md.
  {
    files: ["src/components/editor/**/*.{ts,tsx}"],
    ignores: [
      "src/components/editor/shared/**",
      "**/__tests__/**",
      "**/*.test.{ts,tsx}",
      "**/*.spec.{ts,tsx}",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...CHROME_TOKEN_SELECTORS,
        {
          selector:
            "JSXOpeningElement[name.name='input'] JSXAttribute[name.name='type'] Literal[value=/^(date|range|color)$/]",
          message:
            "Editor controls must use the shared field-model wrappers — DateBox/DatePair (date), ChromeSlider (range), ColorField (color) — not a raw <input type=…>. See docs/editor-chrome-control-set.md (§3).",
        },
      ],
    },
  },
  {
    files: ["scripts/*.mjs", "scripts/wordpress-import/**/*.{mjs,ts}", "server/worker/templates/prerender.mjs", "server/worker/templates/server/*.mjs"],
    // Operational one-off tooling that runs offline over trusted local inputs (the
    // WordPress export files) — the ReDoS / non-literal-RegExp heuristics are false
    // positives here (no untrusted runtime input).
    rules: {
      "no-console": "off",
      "security/detect-unsafe-regex": "off",
      "security/detect-non-literal-regexp": "off",
    },
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node, parserOptions: { projectService: false } },
  },
);
