/**
 * `@/types` barrel — the single import path for every application TypeScript
 * type. Definitions live in cohesive domain modules alongside this file
 * (section.ts, page.ts, common.ts, style.ts, section-content.ts); this file
 * only re-exports them so the ~250 existing `@/types` importers keep working
 * unchanged. Most exports are `z.infer<>` derivations of the Zod schemas in
 * `src/schemas/`; `EffectiveColors`/`StyleSettings` in `style.ts` are the only
 * hand-authored exceptions. Add new types to the matching domain module (or a
 * new one) and re-export it here — do not add type definitions directly to
 * this file.
 */

export type * from "./section";
export type * from "./page";
export type * from "./common";
export type * from "./style";
export type * from "./section-content";
