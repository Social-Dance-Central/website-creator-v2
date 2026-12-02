/**
 * @file section-backend-ids.ts
 * @description The festival-backend ids kept in section content: a points-pool question's
 * `poll_id` and a survey's `survey_id`. The backend stores answers, option weights and
 * submissions against that id, so two sections on one page must never share it — on Publish
 * both would sync to one backend row (one replaces the other's options, answering one locks
 * the other). This module is the one place that:
 * - makes the slug ids the poll and survey editors assign (`uniqueSlugId`);
 * - gives every section copied into a page (duplicate section, duplicate page, section JSON
 *   import, full-page import) an id no other section on the page uses (`withUniqueBackendIds`);
 * - lists the ids other sections use (`backendIdsInUse`) and the sections that share one
 *   (`duplicateBackendIds`), which the editors and the Publish-time sync check.
 * Editor-only; pure.
 */

/** The content field that holds the backend id, per section type. */
const BACKEND_ID_FIELDS = { poll: "poll_id", survey: "survey_id" } as const;

export type BackendIdSectionType = keyof typeof BACKEND_ID_FIELDS;

interface SectionLike {
  id?: unknown;
  type?: unknown;
  label?: unknown;
  content?: unknown;
}

/** A plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether the section type keeps a festival-backend id in its content (poll, survey). */
function isBackendIdType(type: unknown): type is BackendIdSectionType {
  return type === "poll" || type === "survey";
}

/** The section's trimmed backend id ("" when it has none or is not a poll/survey). */
function backendIdOf(section: SectionLike): string {
  if (!isBackendIdType(section.type) || !isRecord(section.content)) return "";
  const raw = section.content[BACKEND_ID_FIELDS[section.type]];
  return typeof raw === "string" ? raw.trim() : "";
}

/** A URL/answer-key-safe slug: lowercase, accents stripped, non-alphanumerics to "-". */
function slugify(text: string, maxLength: number): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/, "");
}

/** Six random base-36 characters. */
function randomSuffix(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

/** `<prefix>-<6 random characters>`, the id of a pool, survey or option with no usable text. */
export function randomId(prefix: string): string {
  return `${prefix}-${randomSuffix()}`;
}

/**
 * A slug of `text` that is not in `taken` (`text`, then `text-2`, `text-3`, …); a random id
 * when the text has no slug or every candidate is taken.
 */
export function uniqueSlugId(text: string, taken: readonly string[], prefix: string, maxLength = 60): string {
  const base = slugify(text, maxLength);
  if (!base) return randomId(prefix);
  if (!taken.includes(base)) return base;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base}-${String(n)}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return randomId(prefix);
}

/** Backend ids the OTHER sections of `type` use on the page (all of them without `exceptSectionId`). */
export function backendIdsInUse(
  sections: readonly SectionLike[] | undefined,
  type: BackendIdSectionType,
  exceptSectionId?: string,
): string[] {
  return (sections ?? []).flatMap((section) => {
    if (section.type !== type || (exceptSectionId !== undefined && section.id === exceptSectionId)) return [];
    const id = backendIdOf(section);
    return id ? [id] : [];
  });
}

/**
 * A new backend id for a section whose id `id` another section also uses: the old id plus a
 * random part (`quiz-1` → `quiz-1-k3m9qx`), never one in `taken`. The random part (rather than
 * `-2`) keeps it clear of ids that sections deleted earlier left in the backend, whose answers
 * would otherwise attach to it.
 */
export function freshBackendId(id: string, taken: ReadonlySet<string> | readonly string[], prefix: string): string {
  const isTaken = (candidate: string) => ("has" in taken ? taken.has(candidate) : taken.includes(candidate));
  const base = slugify(id, 50) || prefix;
  let fresh = `${base}-${randomSuffix()}`;
  while (isTaken(fresh)) fresh = `${base}-${randomSuffix()}`;
  return fresh;
}

/**
 * Sections about to be copied into a page: every poll or survey whose backend id is already
 * used — by a section in `existing` or by an earlier section of `incoming` — gets a fresh id
 * from {@link freshBackendId}. Changed sections are new objects; the rest are returned as is.
 */
export function withUniqueBackendIds<S extends SectionLike>(
  incoming: readonly S[],
  existing: readonly SectionLike[] | undefined,
): S[] {
  const taken: Record<BackendIdSectionType, Set<string>> = {
    poll: new Set(backendIdsInUse(existing, "poll")),
    survey: new Set(backendIdsInUse(existing, "survey")),
  };
  return incoming.map((section) => {
    const id = backendIdOf(section);
    if (!id || !isBackendIdType(section.type) || !isRecord(section.content)) return section;
    const used = taken[section.type];
    if (!used.has(id)) {
      used.add(id);
      return section;
    }
    const fresh = freshBackendId(id, used, section.type);
    used.add(fresh);
    return { ...section, content: { ...section.content, [BACKEND_ID_FIELDS[section.type]]: fresh } };
  });
}

/** A backend id used by two or more sections, with those sections' labels in page order. */
export interface SharedBackendId {
  id: string;
  labels: string[];
}

/** Every backend id that two or more sections of `type` share on the page. */
export function duplicateBackendIds(
  sections: readonly SectionLike[] | undefined,
  type: BackendIdSectionType,
): SharedBackendId[] {
  const byId = new Map<string, string[]>();
  for (const section of sections ?? []) {
    if (section.type !== type) continue;
    const id = backendIdOf(section);
    if (!id) continue;
    const label = typeof section.label === "string" && section.label.trim() ? section.label.trim() : id;
    byId.set(id, [...(byId.get(id) ?? []), label]);
  }
  return [...byId.entries()]
    .filter(([, labels]) => labels.length > 1)
    .map(([id, labels]) => ({ id, labels }));
}
