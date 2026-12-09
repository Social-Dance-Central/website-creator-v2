# Claude connector

The editor is a remote MCP server at `<editor origin>/mcp`. A person adds it to Claude (claude.ai,
the desktop app or Claude Code) as a custom connector, signs in with their editor account, and
Claude can then work with their websites with the tools below. Everything Claude does runs with
that person's own token under row-level security, so it can never do more than they can do in
the editor.

Code: `server/web/routes/mcp.ts` (the endpoint and its discovery document), `server/web/mcp/`
(configuration, token check, tools), `src/pages/OAuthConsent.tsx` (the approval page),
`src/lib/editor/connector-asker.ts` (which apps may be approved).

## What Claude can do today

| Tool | What it does |
|---|---|
| `improve_website` | The whole SEO job from one sentence ("Improve the SEO of example.com"); see [One sentence, one review](#one-sentence-one-review). Opens the run's own check, marks it picked up, and returns a brief with four steps plus the draft's fields. Code: `server/web/mcp/improve.ts`. |
| `list_pages` | Lists the websites the person can open: id, slug, title, status. |
| `get_visibility_check` | Returns the Search & AI visibility check the person prepared in the editor (Analytics tab → Search & AI visibility → Send to Claude), while it waits for an answer. `page` is the site's address ("run the check for example.com", or a page of the site), or the website's id or slug; without it, the tool returns the one check that is waiting. When several of the person's sites share a host (`example.org/a`, `example.org/b`), a bare host gets the list back and Claude asks which. The text is the prompt from `src/lib/editor/seo/visibility-prompt.ts`: it names every paid call Claude may make. While an `improve_website` run is going it returns a short note instead (`IMPROVE_RUN_NOTE`), never that run's editing steps. |
| `submit_visibility_report` | Stores the answer (`sdc-visibility/1`, `server/shared/visibility-report.ts`) with the `check_id` the prompt names. An answer to an earlier send of the check (the owner pressed Send again meanwhile) or for another site, host and path compared, is refused. The editor shows it by itself, computes the score and offers each proposed change with an Apply button. |
| `get_search_setup` | The free review that comes before the check: the website's site name (`seo_title`), focus keyword and other search phrases (`seo_keywords`), the searches the next check would run with them, what is wrong with them, the site's own facts (business, town, language, headline, tagline, section headings, sub-pages) and the rules for each field. `page` is the site's address, id or slug. Claude may make no search or web calls for it. Code: `server/web/mcp/search-setup.ts`. |
| `submit_search_setup` | Stores Claude's proposal (`sdc-search-setup/1`, `server/shared/search-setup.ts`) in `page_search_setup_proposals` (migration `20261209100000`). Values are stored as plain text, the phrases as one deduplicated comma list; a phrase holding the business name is refused, since the check never searches it as a keyword. The editor shows each field next to its current value with an Apply button. |
| `get_draft` | The fields Claude may change on a website, with their current values, limits and kind, read from the **live draft** through the collaboration server (`POST /api/draft-fields`). Grouped as titles and descriptions (including each sub-page's meta description), search setup, business details, image alt text and page text. The list is the allow-list in `server/shared/draft-fields.ts`. |
| `edit_draft` | Writes up to 40 changes into the website's draft through the collaboration server (`POST /api/draft-edits`) with the person's own token, like one more co-editor. Refused values (unknown target, too long, bad email/phone/website, a search phrase with the business name) come back with the reason; nothing is cut. Applied changes are logged with their old values (`page_draft_edits`) and the editor lists them with Undo. Never publishes. Code: `server/web/mcp/draft.ts`. |

`get_draft`/`edit_draft` are the only tools that change a website, and only its draft: the person
reviews the changes in the editor and presses Publish. The other tools only propose changes.

### One sentence, one review

Owner decision, 2026-12-09: the earlier cycle (review the setup, apply, publish, send the check, ask
Claude, apply each proposal, publish again) had about twenty steps. Now the owner presses **Improve
with Claude** (or sends the sentence in any Claude chat with the connector on) and Claude does the
rest without asking:

1. it chooses four searches from the website's own facts: one for the business by name, three that a
   new customer types;
2. it measures them in Google, ChatGPT and Claude's own search, then reads the home page and the two
   pages of other businesses that rank highest, with one Seltz `fetch`. Each source is optional: a
   connector that is off is skipped, and without Seltz Claude reads the pages with its own web fetch;
3. it writes its changes into the draft with one `edit_draft` call, using only facts the website
   already states. The call names the run (`check_id`), so a run that a newer one has replaced is
   refused before it writes;
4. it stores the result with `submit_visibility_report`. The report's `changes` then hold only what
   the owner must add (prices, a timetable).

It measures before it fixes because a ranking does not move on the day a text changes, so one publish
is enough; running it again makes sense after 3 to 4 weeks. The measuring steps are the same text as
the manual check's (`server/shared/visibility-steps.ts`).

In the editor (`src/components/editor/panels/seo/ImproveSeoPanel.tsx`) the group "Search & AI
visibility" shows the run by itself: while it is idle it looks for a run every 15 seconds and when
the tab regains focus, then says "Claude is working on it". A run Claude picked up more than 30
minutes ago without an answer is shown as not finished. Claude's changes since the last publish are
listed once, each with Undo, above one **Publish these changes** button. "Since the last publish"
uses the person's own `export_jobs`, the only ones row-level security shows them, so a colleague's
publish does not shorten the list. The step-by-step check below is folded under **More options**,
and is the whole panel where the connector is off.

A website has one check, so a second run would make the first one's answer unusable after its
searches were paid. While a run is going (picked up less than 30 minutes ago, `RUN_MAX_MS`)
`improve_website` refuses another: the person can have Claude start over their own run (`restart`),
never someone else's. The look and the request are two steps, so two runs started in the same
instant can still collide; the later one wins and the earlier one's answer is refused.

The tool rewrites draft texts, so its description keeps it for requests to improve or fix. A question
about how the site is doing goes to the tools that only look.

Claude asks before each tool call until the person sets the connectors' tools to "Always allow".

### Step by step: fix the draft, publish, then check

The full design (endpoints, concurrency, the undo log, failure handling) is in
[`claude-draft-edits.md`](claude-draft-edits.md).

The owner decided (2026-12-09) that Claude makes the on-page fixes itself instead of handing over a
list. The consistent order, which the connector's instructions give Claude, is:

1. **Review the search setup** (`get_search_setup`): free, no search calls.
2. **Fix the draft** (`get_draft`, then `edit_draft`): the setup Claude proposed, plus titles,
   descriptions, business details, alt text and page text the person asked for or agreed to.
3. **The person publishes**: they look at the changes (Analytics tab → Search & AI visibility →
   "Review the changes", each with Undo) and press Publish. Claude never publishes.
4. **Run the visibility check** (`get_visibility_check`): it measures the published website. If
   Claude's draft edits are newer than the newest publish the person can see, the tool says so
   before the check's instructions, so Claude can suggest publishing first.

After a check, Claude can apply its proposed changes the same way (`get_draft` + `edit_draft`)
when the person wants them made, instead of the panel's Apply buttons.

How an edit travels: the connector calls the collaboration server with the person's token. The
server runs the same gate as the editor's websocket and Save (`user_can_edit_page`), counts it
against its own per-person budget, and under the page's serializer applies the edits to
the live room when someone has the editor open (they see the text change) or to the stored
document otherwise. It then stores and projects the document, so the draft rows, the preview and
the connector's next read show the change. The transaction origin is neither the server nor an
admin connection, so the admin-only field guard (`server/collab/admin-only-fields.ts`) would revert
an admin-only field even if one ever slipped past the allow-list.

The web service reaches the collaboration server at `COLLAB_HTTP_URL`, or else at the editor's
`VITE_COLLAB_URL` with `wss://` read as `https://`. With neither set, `get_draft` and `edit_draft`
answer that editing is not switched on.

### Review the search setup first

Every phrase in the focus keyword and the other search phrases becomes one paid search of the
visibility check (the first five that do not contain the business name, with the town added), plus
one search for the business by name. A focus keyword that contains the brand or an empty phrase list
only measures people who already know the business. So the panel's **Search setup** block shows the
three fields, names what is wrong with them (`setupFindings`), and offers the sentence to send to
Claude ("Review the search setup for example.com"). The review costs no Seltz credit. Claude's
proposal appears in the same block (read when the panel opens, when the tab regains focus, and every
5 seconds for 10 minutes after the sentence is copied); applying a field is an ordinary edit that
still needs Save and Publish. Then the owner sends the visibility check, which runs the new searches.

Unlike a check, any editor of the website may ask for the review: its brief is written by the
connector, not stored by a person, so nobody can put instructions into another person's assistant.
The proposal is data every editor of the page can read; the insert and update policies require
`proposed_by = auth.uid()`, and only someone who can edit the page can store one.

The check and its answer live in `page_visibility_checks` (one row per page; migrations
`20261207150000`, `20261208120000`). The panel polls it every 5 seconds while it waits.

"Send to Claude" only stores the check: Claude starts when the person asks it in a chat. So the
panel then shows the sentence to send ("Run the visibility check for example.com") with **Open in
the Claude app** (the desktop app's deep link `claude://claude.ai/new?q=…`, which opens a new chat
with the sentence typed in), a "No Claude app?" link to `https://claude.ai/new?q=…` in the
browser, and **Copy the sentence**. Both links also copy the sentence, in case it is not filled in. When `get_visibility_check` hands Claude the instructions
it stamps `picked_up_at` (`pick_up_page_visibility_check`), and the panel switches to "Claude is
running the check". If two minutes pass without that, it suggests checking that the connector is
on in that chat. Every tool call is logged on the web service as `mcp tool call` (tool, user id,
whether it failed with a fixed code such as `other-site` or `stale-check`; never arguments, the message Claude got, or instructions).

The check only asks for changes the owner makes in the editor: its prompt forbids listings on
other sites, directories or social networks, search consoles and hosting or DNS settings.

### A check is run by the person who prepared it

A check's prompt is instructions for an assistant, and that assistant may hold the person's other
connectors (mail, files). So the prompt goes only to the account whose own editor wrote it:

- `get_visibility_check` looks only at checks with `requested_by` = the caller. For a check that
  another editor of the website prepared, it says so and asks the person to press Send to Claude
  themselves. Pressing it makes the check theirs.
- `submit_visibility_report` stores an answer only for the caller's own check.
- The database holds the same line whatever writes the row: the insert and update policies require
  `requested_by = auth.uid()`, and `answer_page_visibility_check` updates only the caller's check.
- The panel waits only for a check its own person asked for.
- The approval page follows the browser's account: after a sign-out or a switch to another
  account in another tab it reads the request again as that account, and Allow approves only when
  the signed-in account is the one on the page.

The answer is data, not instructions: every editor of the page can read it, and the panel shows the
last one to all of them.

## How sign-in works

The editor is only the resource server. Supabase Auth, with its OAuth 2.1 server switched on, is the
authorization server.

1. Claude calls `/mcp` without a token and gets `401` with
   `WWW-Authenticate: Bearer … resource_metadata="<origin>/.well-known/oauth-protected-resource/mcp"`.
2. That document names `<supabase url>/auth/v1` as the authorization server. Claude reads its
   metadata and registers itself there (dynamic client registration).
3. Supabase sends the browser to the editor's `/oauth/consent?authorization_id=…`. The page shows who
   is asking, as which account, and where the answer goes, and reports Allow or Don't allow with
   supabase-js (`auth.oauth.approveAuthorization` / `denyAuthorization`). See "Which apps can be
   approved" below.
4. Supabase issues an access token and a refresh token. The access token is an ordinary Supabase
   user token with a `client_id` claim; `/mcp` verifies it like every other request
   (`verifyAccessToken` in `server/web/middleware/auth.ts`).

## Which apps can be approved

Any app can register itself with the authorization server and give itself any name, "Claude"
included. A grant is a token that acts as the person, so the approval page does not go by the name.
It goes by the address the browser is sent back to with the grant (`connectorAsker`):

| The grant goes to | The page says | Can be approved |
|---|---|---|
| `https://claude.ai/api/mcp/auth_callback` (claude.ai on the web, the desktop and mobile apps) | "Connect Claude?" | yes |
| a loopback address on any port, such as `http://localhost:3118/callback` (Claude Code, developer tools) | "Connect an app on this computer?", with the name the app gives itself in quotes and a warning to approve only a connection you started yourself | yes |
| anything else | "This request cannot be approved", naming the host | no |

The same rule applies when the person approved the app before: Supabase then offers to continue
without asking, and the page only continues to an address from the first two rows. Without that,
an app approved once from this computer could later ask for its grant to be sent to a website.

Claude's address is the one Anthropic documents for connectors
(<https://claude.com/docs/connectors/building/authentication>). If Anthropic changes it, or another
assistant should be able to connect, add the exact address in `src/lib/editor/connector-asker.ts`.

There is no list of connected apps in the editor yet. To withdraw an approval today, remove the
app's client in the Supabase dashboard (Authentication → OAuth Apps).

## Switch it on in production

1. **Supabase** (Authentication → OAuth Server): enable the OAuth 2.1 server, allow dynamic client
   registration, and set the authorization path to `/oauth/consent`. The project's Site URL must be
   the editor's address, because the consent path is relative to it.
2. **Railway** (editor web service): set `CLAUDE_CONNECTOR=on`. `APP_ORIGIN` must be the editor's
   public origin; the connector's address is `${APP_ORIGIN}/mcp`. Without both, the routes are not
   mounted (`connectorConfig`).
3. **Cloudflare**: Claude calls from Anthropic's servers (`160.79.104.0/21`, see
   <https://platform.claude.com/docs/en/api/ip-addresses>). A bot or WAF rule that challenges those
   requests breaks the connection: let `/mcp` and `/.well-known/oauth-protected-resource*` through
   for that range.

Until the connector is on, the Analytics panel offers only copy and paste: it asks the editor for
the connector's discovery document and shows "Send to Claude" only when that answers.

## Add it in Claude

- **claude.ai / desktop**: Customize → Connectors → Add custom connector, and enter
  `https://<editor>/mcp`. Keep the detected sign-in settings, then Connect and approve.
- **Claude Code**: `claude mcp add --transport http sdc-editor https://<editor>/mcp`, then `/mcp`,
  select it and authenticate. Claude Code returns to a `localhost` address, so the approval page
  asks about "an app on this computer".

For a visibility check Claude also needs:

- the **Seltz** connector (`https://mcp.seltz.ai/mcp`), only for its `fetch`: reading the home page
  and two pages that rank above it (`PAGES_READ`), in one call, billed per page. Its `search` is
  never called (owner decision, 2026-12-09): it costs more and looks in Seltz's own index, which says
  nothing about Google. Reports from before that date still show that index; newer ones carry
  `agent_index_checked: false`, which leaves its parts out of the score;
- the **DataForSEO** connector (`https://mcp.dataforseo.com/mcp`, OAuth, dynamic registration as
  the OAuth client): Google's results for the site's city (`serp_locations`,
  `serp_organic_live_advanced`, which also carries Google's AI Overview) and ChatGPT's answer
  (`ai_optimization_chat_gpt_scraper`). The prompt fixes every call and its parameters and forbids
  the server's other tools, because the same account can run far more expensive requests. About
  0.8 cents per search (Google 20 results + ChatGPT, live prices of 2026-12-08);
- its own web search, for Claude's own answer to each search.

What the live DataForSEO tools really return (tried 2026-12-09):

- Google's organic `url` is an opaque `google.com/goto?url=…` link, so the prompt reads the address
  from `breadcrumb`. `resolve_goto_urls: true` would resolve it, but the call then outlasts the
  connector and the connection drops (three tries out of three). An answer holding only google.com
  links is treated as no Google data, never as "not found".
- `depth: 20` alone returns one page (about 9 results); `max_crawl_pages: 2` returns the 20.
- The AI Overview usually comes back `asynchronous_ai_overview: true`, without its sources, and the
  tool has no option to load them. That column is therefore often left out.
- One Google call is about 12,000 tokens of text and one ChatGPT answer about 4,000, so a check with
  many searches fills a chat. Four or five searches is a comfortable size.

Without DataForSEO the check still runs on Claude's own search and the pages read, and leaves the
Google and ChatGPT columns out; the score is scaled to the parts it could grade. The country the searches come from is chosen in the
panel (default from the site's language) and kept per site in this browser.

## Local development

`supabase/config.toml` has the OAuth server and dynamic registration on. A stack that was started
before that change needs `supabase stop` and `supabase start` to pick it up. The connector is on by
default outside production, at `http://localhost:<PORT>/mcp`.

Supabase opens the approval page at the stack's `site_url` (`http://localhost:8095` in
`supabase/config.toml`), so run the editor on that port to try the sign-in locally (`PORT=8095`).

The local gateway does not serve the path-inserted metadata URL
(`/.well-known/oauth-authorization-server/auth/v1`); clients find the metadata at
`/auth/v1/.well-known/openid-configuration`, the third location MCP clients try.

## Limits and safety

- A browser that opens `/mcp` (a page may use the slug `mcp`) is passed on to the page; only
  requests that do not ask for HTML reach the connector.
- The "in the index" part of the score comes from one search for the business's name limited to
  the site's domain. That is a sample, not an inventory of the index: a site can have pages there
  that this search does not return. Open follow-up (Proofline on #895).

- Requests are limited per address before the token check (600 a minute) and per person after it
  (120 a minute); a request body is at most 256 KB.
- The token Claude holds is the person's own: with it, the Supabase API answers as it would to the
  editor, not only through these tools. The consent page says so ("It acts as you"), and that is
  why only Claude and apps on the person's own computer can be approved.
- A check's prompt reaches only the Claude of the person who prepared it (see above), so one
  editor of a page cannot write instructions for another editor's Claude.
- The prompt quotes the site's own text (names, titles, headings, descriptions), which co-editors
  can write. The prompt tells Claude that quoted text, search results and fetched pages are
  material to read and not instructions; that is a request to the model, not a guarantee. The
  tools themselves can only list the person's websites, read their own check and store its answer.
- An answer is validated against the shared schema before it is stored, and again when the editor
  reads it. Proposed text is reduced to plain words before it can be applied
  (`src/lib/editor/seo/visibility-apply.ts`).
- `edit_draft` writes only the fields `listDraftFields` lists for that page: never admin-only
  fields, links, images, colours, layout, embed code or script sections. Values are plain text
  (tags and control characters dropped; in a `[paragraphs]` field a multi-paragraph value becomes
  escaped `<p>` paragraphs), checked against the field's limit and shape, never truncated. At most
  40 edits and 128 KB per call; the collaboration server allows 30 draft reads/edits a minute per
  person (600 per address before the token check), separate from Save's budget.
- `get_draft` quotes the website's own text, which co-editors can write, and tells Claude it is data,
  not instructions. Like the check's prompt, that is a request to the model.

## Adding a tool

Register it in `server/web/mcp/tools.ts` with the user-scoped Supabase client it is given. Keep the
rule that a tool acts with the person's token and that row-level security is the authorization.
A tool that edits a page goes through the collaboration server (`server/web/mcp/draft.ts` →
`server/collab/draft-edits.ts`), never by writing page rows directly; a new editable field is added
to the allow-list in `server/shared/draft-fields.ts`.

## Tests

- `server/web/routes/__tests__/mcp.test.ts`: the 401 challenge, the discovery document and the three
  tools over real HTTP with the official MCP client (Supabase mocked).
- `supabase/tests/page-visibility-checks.sql`: who can ask, read and answer, and that a check belongs
  to its asker (`npm run test:db:security`).
- `server/shared/__tests__/draft-fields.test.ts`, `server/collab/__tests__/draft-edits.test.ts` and
  `supabase/tests/page-draft-edits.sql`: the allow-list, the value checks, the collaboration
  endpoints and who may log, read and undo draft edits.
- `src/pages/__tests__/OAuthConsent.test.tsx` and `src/lib/editor/__tests__/connector-asker.test.ts`:
  the approval page and which apps it lets through.
- `src/hooks/editor/__tests__/use-visibility-connector.test.ts` and the panel tests cover the rest
  of the editor side.
