# Claude edits the draft

Claude, through the editor's connector (`/mcp`, see [`claude-connector.md`](claude-connector.md)),
can change a website's **draft**: the texts visitors do not see (titles and descriptions for Google,
the search setup, descriptions of images and videos) and, only when the person asks for it, the texts they do. A change behaves like one more co-editor. Anyone with the editor open
sees the text change, the change is saved like any other, and the owner can undo it in the editor.
Claude never publishes. The owner reviews the changes and presses Publish.

The owner chose this design on 2026-12-09. Before it, Claude could only propose changes (the
search setup proposal and the step-by-step check's Apply buttons, both removed since), which made fixing a site a
two-step chore: Claude proposed, and the person copied the text in.

Built in three PRs:
- #902: the collaboration endpoint, the field allow-list and the undo log table;
- #903: the connector tools `get_draft` and `edit_draft`;
- #904: the editor's "Changed by Claude" list with Undo.

Since then `improve_website` runs the whole job from one sentence, and the list became the one review
before publishing: see "One sentence, one review" in [`claude-connector.md`](claude-connector.md).

## The flow, end to end

```
 Person ── asks Claude ──▶ Claude (claude.ai / desktop / Claude Code)
                              │  MCP over HTTPS, person's own Supabase token
                              ▼
                    Editor web service  /mcp           server/web/mcp/
                      get_draft ─────────┐
                      edit_draft ────────┤ POST, Bearer <person's token>
                                         ▼
                    Collaboration server (Hocuspocus)  server/collab/
                      /api/draft-fields  read the live draft's allowed fields
                      /api/draft-edits   apply edits to the live Y.Doc
                                         │ persist binary + project to pages_v2 (the draft)
                                         ▼
                    Editors with the page open see the change live
                                         │
 Web service logs each applied edit ─────┴──▶ page_draft_edits (old + new value)
                                                    │
                    Editor: Analytics → Search & AI visibility → "Review the changes" → Undo
                                                    │
                    Person presses Publish  ──▶ export ──▶ live website
                                                    │
                    3 to 4 weeks later: improve_website again, which measures first
```

Claude comes to the draft in two ways:

- **`improve_website`**: the whole SEO job from one sentence. Its brief carries the fields, so Claude
  goes straight to `edit_draft`.
- **`get_draft`, then `edit_draft`**: one text, or the SEO score and the Google preview. `get_draft`
  lists the fields, their current values and what the score still has open.

Either way the person then looks at the list in the editor, undoes anything they don't want, and
presses Publish.

## Why it goes through the collaboration server

The page's live collaboration document (a Yjs `Y.Doc` in a Hocuspocus room) is the **only
writer** of page fields. The collaboration server stores it continuously as a binary and
*projects* it into the draft rows (`pages_v2`, `sections`, `page_settings`). If something wrote
`pages_v2` directly, the next store from an open editor would overwrite it. So the connector never
writes page rows. It asks the collaboration server to apply the edit to the document, like a
co-editor typing.

The connector calls the collaboration server **with the person's own access token**. The
connector's OAuth token is an ordinary Supabase access token, so the collaboration server checks it
exactly as it checks an editor opening the websocket or pressing Save (`authorizePage` →
`user_can_edit_page`). Claude can only edit pages the person can edit, and the edit counts as
theirs.

## Pieces and where they live

| Piece | File | Role |
|---|---|---|
| Allow-list and value rules | `server/shared/draft-fields.ts` | `listDraftFields(page)`, `checkDraftValue`, `applyDraftEdits(doc, edits, origin, mode)`. Shared by the collab server, the connector (limits) and the editor (Undo). |
| Collab endpoints | `server/collab/draft-edits.ts` | `makeDraftFieldsHandler`, `makeDraftEditsHandler`, body parsing, `DraftDocBusyError`. |
| Collab wiring | `server/collab/collab-server.ts` | Routes `/api/draft-fields` and `/api/draft-edits` in `onRequest`, plus the rate limits. `resolveDraftDoc` picks the live room or the stored binary. `makeOnLoadDocument` takes the page serializer. |
| Connector client | `server/web/mcp/draft.ts` | Collab HTTP client, error mapping, problem texts, the edit log, the `get_draft` brief. |
| Connector tools | `server/web/mcp/tools.ts` | `get_draft`, `edit_draft`: the name check, the size check, reconciling after a timeout, and the answer text. |
| SEO score | `server/shared/seo-score.ts`, `server/web/mcp/score.ts` | The editor's 0–100 score, what is still open in it, and the score before and after an edit. |
| Undo log | `supabase/migrations/20261209120000_page_draft_edits.sql` | Table `page_draft_edits`, its RLS, and the RPC `log_page_draft_edits`. |
| Editor list | `src/components/editor/panels/seo/ClaudeChanges.tsx` | The rows of the change lists, with Undo (`ImproveSeoPanel.tsx` decides which are still to review). |
| Editor data | `src/lib/editor/seo/draft-edits.ts`, `src/hooks/editor/use-draft-edits.ts` | Read, group and mark undone. Polls every 15 s and on window focus. |
| Editor Undo write | `src/store/editor-store.yjs.ts` (`restoreDraftFields`) | Writes old values back through the local Y.Doc. |

## What Claude may change

`listDraftFields(page)` builds the allow-list from the page itself, so a target exists only if that
page has the section or item. Each field has a **target** (the address Claude sends), a **group**,
a **kind**, a **max** length and a short description.

**Page fields** (`page.<key>`):

| Group | Targets (max characters) |
|---|---|
| Titles and descriptions | `home_seo_title` (70, the home page's title in Google; empty = the headline), `seo_description` (160), `og_title` (90), `og_description` (200) |
| Search setup | `seo_title` (60, the site name), `focus_keyword` (80), `seo_keywords` (300, comma list) |
| Business details | `business_description` (300), `business_email` (email), `business_phone` (phone), `business_address`, `business_postal_code`, `business_locality`, `business_region`, `business_country`, `business_website` (url, made absolute), `location_text` |
| Image and video descriptions | `hero_image_alt`, `logo_alt`, `og_image_alt` (200 each), `hero_slides.<slideId>.alt` (200), `hero_video_description` (300, when the header has a video) |
| Page text (visible) | `title` (70, the headline), `tagline` (300, paragraphs) |

**Section fields** (`section:<id>.<path>`):

| Target | Kind and max | When it is listed |
|---|---|---|
| `section:<id>.label` | line, 120 | every section (the heading) |
| `section:<id>.description` | paragraphs, 2000 | every section (the subtitle under the heading) |
| `section:<id>.seo_title` | line, 70 | the same sub-page sections: the title of that page in Google |
| `section:<id>.content.videoDescription` | line, 300 | `video` sections with a video |
| `section:<id>.seo_description` | line, 160 | sub-page sections (their own route) unless their SEO is switched off (`advanced_seo: false`) |
| `section:<id>.content.text` / `.intro` / `.caption` | 5000 / 2000 / 500 | when the content has that key. It is **paragraphs** only where the section's editor writes HTML (`about` text, `image` caption) or the value already holds HTML; elsewhere it is plain, so `<p>` never shows literally in, say, a survey intro. |
| `section:<id>.content.page_subtitle` | line, 300 | when present |
| `section:<id>.content.<altKey>` | line, 200 | `alt`, `altText` or `*_alt` keys; an `image` section with a picture and no alt yet also gets `content.altText` |
| `section:<id>.content.<list>.<itemId>.<altKey>` | line, 200 | alt text of list items (gallery images…) that have a string `id` |

**Never listed:**
- admin-only fields such as app mode and plugin switches. The test in `draft-edits.test.ts` pins
  this against `ADMIN_ONLY_PAGE_FIELDS`.
- links, images, colours, layout, ordering and visibility.
- quarantined sections, and code or widget sections (`html_block`, `script`, `shortcode`).
- ids that do not match `^[\w-]{1,100}$`.

### Seen and unseen fields

`changesWhatVisitorsSee(target)` says whether a field shows on the published page. Unseen: the titles
and descriptions for Google and for sharing, the search setup, the town, region, postcode and country,
and every image and video description. Everything else, and any target it does not know, counts as
visible: the headline, the tagline, section texts, and the business details the footer prints.

`edit_draft` refuses a visible field unless `visible_text` is true, and always inside an
`improve_website` run. The collaboration endpoint does not apply the rule: it is about what Claude may
do for a request, not about what the person's account may write. The reason is in "Nothing visitors see
changes" in [`claude-connector.md`](claude-connector.md).

### Value rules (`checkDraftValue`)

- HTML tags and stray `<` `>` are removed. Control characters are removed too: Postgres text
  refuses NUL, which would leave the draft rows stale.
- **line**: whitespace is collapsed to one line.
- **paragraphs** (`rich`): each line is one paragraph. A single paragraph is stored as plain text,
  and several become escaped `<p>…</p>` paragraphs.
- **email** and **phone** are shape-checked. **url** goes through `normalizeWebsiteUrl`, which
  makes it absolute (`https://…`) and refuses other schemes and relative paths.
- A value over the field's limit is **refused, never cut**. An empty value is refused.
- Each refusal is reported per edit: `unknown-target`, `missing-value`, `too-long` (with `max`),
  `invalid-email`, `invalid-phone`, `invalid-url`, `not-found` (the section or item has gone) and
  `duplicate-target` (the same field twice in one call; one value per field keeps Undo exact).

## The collaboration endpoints

Both are `POST`s on the collaboration server's HTTP port. Both take `?pageId=<uuid>` (lower-cased
on arrival, because room names use the lowercase id) and `Authorization: Bearer <person's token>`.

### `POST /api/draft-fields`

This reads the allowed fields with their current values from the **live** document: the open room
if there is one, else the stored binary. The answer is `{ ok: true, fields: DraftField[] }`.

### `POST /api/draft-edits`

The body is `{ edits: [{ target, value }] }`: 1 to 40 edits, targets of at most 300 characters,
and at most 128 KB (`MAX_DRAFT_EDITS_BODY_BYTES`, shared with the connector).

The steps, in order:

1. Check the token (`authorizePage`). An invalid token gets **401**.
2. Spend the person's budget. When it is used up, the answer is **429** with `Retry-After`.
3. Resolve the room generation (`authorityEpoch`), hydrating a cold page.
4. **Under the page serializer**, the same per-page lock as store hooks and publish flushes:
   - If the generation changed while the request was queued (a reset or a restore), the answer is
     **409** `stale-generation`.
   - Pick the document: the live room, else the stored binary. If the room is **still loading**,
     the answer is **409** `busy` (see Concurrency).
   - `applyDraftEdits(doc, edits, { source: "draft-edit", userId }, "propose")` checks each edit
     against the allow-list and the value rules, then writes all changing values in **one Yjs
     transaction**.
   - If anything changed, the full document binary is persisted.
   - If any edit was accepted, even an unchanged one, the document is projected into the draft
     rows. A retry after a failed projection therefore still brings the rows up to date.
5. The answer is `{ ok: true, results: [...], saved }`:
   - each result is `{ target, ok: true, before, after, changed }` or
     `{ target, ok: false, problem, max? }`;
   - `saved` is `true` when the projection was written.
   - An unexpected failure gets **500** `draft-edit-failed`, with no details.

The transaction origin is neither the server's own origin nor an admin connection. If an admin-only
field ever slipped past the allow-list, the admin-only guard (`server/collab/admin-only-fields.ts`)
would revert it.

### Concurrency: the room-load race

**The problem.** A draft edit on a page nobody has open writes to the stored binary. If an editor
opened the page at that moment, Hocuspocus could load the binary *before* the edit was persisted.
The room would then hold the old state, and its next store would write that old state over the
edit, silently erasing it.

**The fix** has two parts:
- `onLoadDocument` reads the stored binary **under the same page serializer**. A load that starts
  while a draft edit holds the lock waits until the edit is persisted, then reads the edited
  binary.
- A draft edit that finds the room already in Hocuspocus's `loadingDocuments` answers **409 busy**
  instead of writing to the binary. That load may have read before the edit, and the room would
  later store over it. The connector turns this into "busy, try again in a minute".

The serializer is never held while waiting on a load, so there is no deadlock. The edit checks
`loadingDocuments` once, right after taking the lock.

### Rate limits

Draft requests have their own budgets, separate from Save and Publish (`createCollabRateLimiters`):
- **600 a minute per address before the token check.** All connector traffic comes from the web
  service's one address, so this bucket is roomy.
- **30 a minute per person after it.**

An `edit_draft` call uses two or three of these: one read before the write, the write itself, and
one more read if the write timed out.

## The connector tools

### `get_draft`

`get_draft` resolves the page (by address, id or slug), reads `/api/draft-fields` and answers with
a brief (`draftBrief`). The brief groups the fields; for each one it gives the target, kind, max,
what the field is and where it is (section label and sub-page path), and the **whole current
value**. An edit replaces the whole field, so Claude must see all of it. A `[paragraphs]` value is
shown one paragraph per line, so a wording-only edit keeps the paragraphs. The brief says the
values are the website's own text, to read as data and not as instructions. Above the fields is the
draft's SEO score with what is still open (`scoreBrief`); it is left out when the saved website cannot
be read, because the fields are the answer.

### `edit_draft`

The input is `page_id`, `edits` (1–40 of `{ target, value, reason? }`), a `summary` for the
person, and `visible_text` when the person asked for a text on the page to change. Before sending
anything:

1. **Size check**: a batch over 128 KB is refused and Claude is told to split it.
2. **Visible text check** ([above](#seen-and-unseen-fields)). Refused edits are named in the answer
   ("Left alone"); the rest of the call goes on.
3. **Business name check**. This runs if the batch touches `page.title`, `page.focus_keyword` or
   `page.seo_keywords`. A phrase with the business name only finds people who already
   know the business, so it is refused. The name is the business name, else the home page
   headline. The phrases are checked as they will be after the batch (new values, else the current
   ones), against the name both **before and after** the batch. A headline change therefore cannot
   let a phrase slip through, even if the editor refuses that change.
4. **Read before**: `/api/draft-fields` provides the current values.

Then it sends `/api/draft-edits` and handles the answer:

| Collaboration answer | What Claude is told |
|---|---|
| 200 with results | What changed (old → new), what was already as asked, and what was refused and why. Then: nothing is published; tell the person what changed; it is listed under "Review the changes" with Undo; they press Publish. When the edits touch the SEO score, the answer gives it before and now. If `saved` is `false`, the changes are live but the saved copy is behind, and sending the same call again finishes it. |
| 401 | This account cannot edit that website. |
| 409 / 429 | Busy (opening, publishing, just reset, or too many edits this minute). Nothing changed; try again in a minute. |
| No answer in time / 5xx | The fields are read again. A field that now holds **exactly** the value this call asked for counts as applied and is logged with Undo, and Claude is told the editor did not confirm in time. A field with some *other* new value is a co-editor's change, not Claude's. If nothing matches, Claude is told the service is unavailable. |
| No collab address configured | Editing the draft is not switched on. |

Each applied edit is logged through the RPC `log_page_draft_edits`, with the person's token and one
batch id per call. If the log fails, the edit still stands and Claude is told the editor's list
could not be updated.

## The undo log: `page_draft_edits`

| Column | Notes |
|---|---|
| `id`, `page_id`, `batch_id` | One batch per `edit_draft` call. |
| `target` | ≤ 300 characters, as in the allow-list. |
| `before_value`, `after_value` | ≤ 200 000 characters each. |
| `reason` | Claude's summary, ≤ 500 characters, plain text. |
| `edited_by`, `edited_at` | The person whose token made the edit. |
| `undone_at`, `undone_by` | Set when Undo is pressed. |

**Row-level security:**
- People who can edit the page may **read** and **delete**. The editor offers no "clear" button:
  they age out through the trim instead.
- **Insert** requires `edited_by = auth.uid()` and not undone.
- **Update** is column-granted for `undone_at` and `undone_by` only, with
  `undone_by is null or = auth.uid()`.

**RPC.** `log_page_draft_edits(p_page_id, p_batch_id, p_reason, p_edits jsonb)` is
`SECURITY INVOKER`, so RLS applies. It takes at most 40 edits per call. It also trims the page's
log to **30 days and 200 rows**.

The DB tests are in `supabase/tests/page-draft-edits.sql`, run by `scripts/test-db-security.sh`.

The log is a convenience for review and Undo. It is not the source of truth: the draft itself is.

## In the editor: "Review the changes"

The list is the first thing under **Analytics → Search & AI visibility** while there are changes to
publish (`ImproveSeoPanel.tsx`; the rows are in `ClaudeChanges.tsx`). It reads the 60 most recent
edits and shows one row per field changed since the last publish (`splitByPublish`): the field's
readable name, the new value, and the old one in a quiet line below. Under it is one **Publish these
changes** button, the same Publish as the toolbar's. Edits that are already online move to "Earlier
changes by Claude". The state of a row comes from comparing with the **current** draft
(`draftEditState`):

- **Undo** is offered when the field still holds what Claude wrote, even if the row is marked
  undone (the editor's own Undo can bring Claude's text back). It writes the old value back
  through the local Y.Doc: `restoreDraftFields` → `applyDraftEdits(..., "restore")` with the local
  origin, then `commitLocalEdit`. The restore carries `expected` (Claude's text) and is refused
  (`changed-since`) if the live field no longer holds it at that moment, so a co-editor's change
  that arrived just before the click is never overwritten. Co-editors see the restore, and it is
  saved like a typed change. An empty old value removes the field again, except a section
  `label`, which stays an empty string. The row is then marked undone in the log.
- **Undone** is shown when the row is marked undone and the field no longer holds Claude's text.
- **"You changed it since"** is shown when the field holds something else now. Undo never overwrites newer text.

The list refreshes every 15 seconds and when the
window regains focus (the person usually comes back from Claude).

## Configuration

| Where | Setting |
|---|---|
| Web service | `COLLAB_HTTP_URL`: the collaboration server's HTTP origin. If it is unset, `VITE_COLLAB_URL` is used with `ws(s)://` read as `http(s)://`. With neither, the draft tools say editing is off. |
| Web service | The connector itself: `CLAUDE_CONNECTOR=on` and `APP_ORIGIN` (see `claude-connector.md`). |
| Supabase | Migration `20261209120000_page_draft_edits.sql`. It applies on merge through the Supabase GitHub integration. |

No new secret is involved. The person's token is passed through per request and never stored.

## Safety summary

- Claude can only touch fields on the allow-list. Admin-only fields are pinned out by a test and
  are reverted by the guard even if one slipped through.
- Each change runs with the person's own token and their editing rights, under the same gate as
  the editor.
- Nothing is published: a person always reviews the change and presses Publish.
- Every applied change is listed with its old value and can be undone. Undo never overwrites newer
  text.
- Values are plain text with limits. A value over its limit is refused, never cut.
- The site's own text is quoted to Claude as data. Telling Claude it is not instructions is a
  request to the model, not a guarantee; the allow-list and the review step are the real limits.

## Tests

| File | Covers |
|---|---|
| `server/shared/__tests__/draft-fields.test.ts` | The allow-list (page, sections, sub-page SEO, alt text, code sections excluded), rich vs plain per section, value rules (tags, control characters, paragraphs, limits, email/phone/url), one transaction, duplicates refused, restore mode. |
| `server/collab/__tests__/draft-edits.test.ts` | Admin-only fields never listed and reverted by the guard; the handler (401/429/409/500, persist only on change, project on any accepted edit, busy while loading); the routes (live room, upper-case id, own rate budget, `/api/draft-fields`); the room load waits for a running edit. |
| `server/web/routes/__tests__/mcp.test.ts` | `get_draft` and `edit_draft` against a fake collab HTTP server: token passed, results and log, refusals, busy / unavailable / off, timeout reconcile (and no credit for a co-editor's value), split-batch, name checks, `saved: false`, whole values with paragraphs, the SEO score before and after. |
| `supabase/tests/page-draft-edits.sql` | RLS and the RPC: who can log, read, mark undone and delete; the 40-edit limit. |
| `src/...` editor tests | `draft-edits.test.ts` (grouping, state), `editor-store.yjs.test.ts` (restore through the Y.Doc), `ImproveSeoPanel.test.tsx` (list, Undo, changed since). |

## Adding a field Claude may change

1. Add it to `DRAFT_PAGE_FIELDS` (and, if visitors never see it, to the unseen ones), or the section rules in `listDraftFields`
   (`server/shared/draft-fields.ts`), with a kind, a limit and a one-line description Claude will
   read. Use the field's real limit from the editor or export.
2. If it is admin-only, don't. The test will fail.
3. Give it a readable name in `ClaudeChanges.tsx` (`pageFieldName` / `draftTargetLabel`), and add the Spanish string
   (`npm run i18n:extract`, fill `es`, `npm run i18n:check`).
4. Add a case to `draft-fields.test.ts`.

## Known limits

- Undo is per field. A batch has no single "undo all" button, but each row has its own Undo.
- The log keeps 30 days and 200 rows per page; older edits fall off the list, and the draft keeps
  them.
- Changes to links, images and layout are out of scope on purpose. Claude can describe those
  changes, but not make them.
