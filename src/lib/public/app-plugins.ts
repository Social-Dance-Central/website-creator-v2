/**
 * @file app-plugins.ts
 * @description Public re-export of the app-plugin contract, which lives in
 * `server/shared/app-plugins.ts` (registry + `resolveAppPlugins`), so existing
 * `@/lib/public/app-plugins` imports keep working. See that file for the
 * switch / enabled / ready levels and what is derived from the registry.
 */

export * from "@shared/app-plugins";
