/** Types for scripts/build-app-setup-sql.mjs (imported by its drift test). */
export declare const APP_SCHEMA_DIR: string;
export declare const FIRST_ORGANIZER_PLACEHOLDER: string;
export declare function buildAppSetupSql(dir?: string): string;
/** One migration without its own top-level `begin;` / `commit;` lines; throws on a file setup.sql cannot run in one transaction. */
export declare function migrationBody(file: string, text: string): string;
