/**
 * @file server/test/supabase-mock.ts
 * @description Test-only helpers for mocking `@supabase/supabase-js`.
 *
 * The server code obtains a client via `createClient(url, key)` inside small
 * factory functions, then issues chained query-builder calls such as
 * `client.from("t").select(...).eq(...).eq(...).single()` or awaits an
 * `insert(...)`/`update(...).eq(...)` chain directly. These helpers build a
 * chainable builder whose filter/select/insert/update/delete methods return the
 * builder, and whose terminal methods (`single`/`maybeSingle`) — and the builder
 * itself, via a `then` — resolve to a configurable `{ data, error }`.
 *
 * NOT a `*.test.ts` file, so it is held to the repo's strict type rules; keep it
 * fully typed (no `any`). Test files import it and cast results as needed.
 */
import { vi } from "vitest";
import type { Mock } from "vitest";

export interface QueryResult<T = unknown> {
  data: T;
  error: unknown;
}

export interface QueryBuilderMock {
  select: Mock;
  insert: Mock;
  update: Mock;
  delete: Mock;
  eq: Mock;
  in: Mock;
  ilike: Mock;
  is: Mock;
  gt: Mock;
  order: Mock;
  limit: Mock;
  abortSignal: Mock;
  single: Mock;
  maybeSingle: Mock;
  /** Makes the builder awaitable (for `await insert(...)` / `update(...).eq(...)`). */
  then: (onFulfilled: (value: QueryResult) => unknown) => void;
}

/**
 * A chainable query-builder stub. Every filter/mutation method returns the same
 * builder; `single`/`maybeSingle` resolve to `result`; awaiting the builder also
 * resolves to `result`.
 */
export function makeQueryBuilder(result: QueryResult): QueryBuilderMock {
  const builder: QueryBuilderMock = {
    select: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    update: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    ilike: vi.fn(() => builder),
    is: vi.fn(() => builder),
    gt: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    abortSignal: vi.fn(() => builder),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (onFulfilled) => {
      onFulfilled(result);
    },
  };
  return builder;
}

export interface SupabaseClientMock {
  auth: { getUser: Mock };
  from: Mock;
  rpc: Mock;
}

export interface SupabaseClientMockOptions {
  /** Drives `auth.getUser(token)`. */
  getUserResult?: { data: { user: unknown }; error: unknown };
  /** Per-table results keyed by the `from(table)` argument. */
  tableResults?: Record<string, QueryResult>;
  /** Fallback result for any table not in `tableResults`. */
  defaultResult?: QueryResult;
  /** Drives `rpc(...)`. */
  rpcResult?: QueryResult;
}

/**
 * Build a fake Supabase client. Wire `from` per table via `tableResults`, the
 * auth user via `getUserResult`, and RPCs via `rpcResult`.
 */
export function makeSupabaseClient(
  opts: SupabaseClientMockOptions = {},
): SupabaseClientMock {
  return {
    auth: {
      getUser: vi.fn(() =>
        Promise.resolve(opts.getUserResult ?? { data: { user: null }, error: null }),
      ),
    },
    from: vi.fn((table: string) =>
      makeQueryBuilder(
         
        opts.tableResults?.[table] ?? opts.defaultResult ?? { data: null, error: null },
      ),
    ),
    rpc: vi.fn(() => Promise.resolve(opts.rpcResult ?? { data: null, error: null })),
  };
}
