/**
 * Preserve the hidden CRDT identities attached to materialized primitive lists.
 *
 * The public Page shape remains ordinary `string[]`. In collaboration mode the
 * Y.Doc materializer adds a non-enumerable symbol sidecar containing each
 * scalar wrapper's stable ID. These immutable helpers carry the sidecar through
 * index-based editor operations, including the otherwise ambiguous case where
 * one of two equal strings is deleted while a peer edits the other.
 *
 * This module intentionally has no Yjs import: the editor components that use it
 * only need the symbol sidecar, not the CRDT runtime. The symbol key must stay
 * identical to the one in `server/shared/page-ydoc.ts`.
 */
const PRIMITIVE_ARRAY_IDENTITIES = Symbol.for("website-creator.collab-primitive-identities");

type IdentifiedArray<T> = T[] & {
  [PRIMITIVE_ARRAY_IDENTITIES]?: readonly (string | undefined)[];
};

function identitiesOf(items: readonly unknown[]): readonly (string | undefined)[] | undefined {
  return (items as IdentifiedArray<unknown>)[PRIMITIVE_ARRAY_IDENTITIES];
}

function attachIdentities<T>(
  items: T[],
  identities: readonly (string | undefined)[] | undefined,
): T[] {
  if (!identities) return items;
  Object.defineProperty(items, PRIMITIVE_ARRAY_IDENTITIES, {
    value: identities,
  });
  return items;
}

export function appendPrimitiveArrayItem<T>(items: readonly T[], value: T): T[] {
  const identities = identitiesOf(items);
  return attachIdentities([...items, value], identities ? [...identities, undefined] : undefined);
}

export function replacePrimitiveArrayItem<T>(
  items: readonly T[],
  index: number,
  value: T,
): T[] {
  const next = [...items];
  next[index] = value;
  return attachIdentities(next, identitiesOf(items));
}

export function removePrimitiveArrayItem<T>(items: readonly T[], index: number): T[] {
  const next = [...items];
  next.splice(index, 1);
  const identities = identitiesOf(items);
  if (!identities) return next;
  const nextIdentities = [...identities];
  nextIdentities.splice(index, 1);
  return attachIdentities(next, nextIdentities);
}

export function splicePrimitiveArrayItems<T>(
  items: readonly T[],
  start: number,
  deleteCount: number,
  ...inserted: T[]
): T[] {
  const next = [...items];
  next.splice(start, deleteCount, ...inserted);
  const identities = identitiesOf(items);
  if (!identities) return next;
  const nextIdentities = [...identities];
  nextIdentities.splice(start, deleteCount, ...inserted.map(() => undefined));
  return attachIdentities(next, nextIdentities);
}
