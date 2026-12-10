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
| `measure_website` | The same measuring for a question ("how visible is example.com?"): three steps and no editing one, so a question never changes the website. |
| `submit_visibility_report` | Both runs end with it. Stores the result (`sdc-visibility/1`, `server/shared/visibility-report.ts`) with the `check_id` the run's instructions name. A result of a run that a newer one replaced, of another person's run or for another site (host and path compared) is refused. The editor shows it by itself and computes the visibility score. |
| `get_draft` | The fields Claude may change on a website, with their current values, limits and kind, read from the **live draft** through the collaboration server (`POST /api/draft-fields`). Grouped by what they are for; see [Nothing visitors see changes](#nothing-visitors-see-changes) for which ones it lists as editable. The list is the allow-list in `server/shared/draft-fields.ts`. It also gives the draft's SEO score and what is still open in it; see [The SEO score and the Google preview](#the-seo-score-and-the-google-preview). |
| `edit_draft` | Writes up to 40 changes into the website's draft through the collaboration server (`POST /api/draft-edits`) with the person's own token, like one more co-editor. A text visitors read is refused unless the person asked for that text to change (`visible_text`). Refused values (unknown target, too long, bad email/phone/website, a search phrase with the business name) come back with the reason; nothing is cut. Applied changes are logged with their old values (`page_draft_edits`) and the editor lists them with Undo. When they touch the SEO score, the answer gives it before and now. Never publishes. Code: `server/web/mcp/draft.ts`. |

`edit_draft` is the only tool that changes a website, and only its draft: the person reviews the
changes in the editor and presses Publish.

Until 2026-12-09 the editor also had a step-by-step check: the owner reviewed the search setup, chose
the searches and the country, sent the check to Claude (or copied a prompt and pasted the answer),
and applied each proposal. The owner had it removed everywhere, with no fallback for an editor
without the connector. Its tools (`get_visibility_check`, `get_search_setup`, `submit_search_setup`)
are gone; the table `page_search_setup_proposals` is still in the database and nothing uses it.

### One sentence, one review

Owner decision, 2026-12-09: the earlier cycle (review the setup, apply, publish, send the check, ask
Claude, apply each proposal, publish again) had about twenty steps. Now the owner presses **Improve
with Claude** (or sends the sentence in any Claude chat with the connector on) and Claude does the
rest without asking:

1. it chooses four searches from the website's own facts: one for the business by name, three that a
   new customer types. Searches the person named in their message come first;
2. it measures them in Google, ChatGPT and Claude's own search, then reads the home page and the two
   pages of other businesses that rank highest, with one Seltz `fetch`. Each source is optional: a
   connector that is off is skipped, and without Seltz Claude reads the pages with its own web fetch.
   A call that fails is made once more after the others, never with other words;
3. it writes its changes into the draft with one `edit_draft` call, using only facts the website
   already states: titles in Google, descriptions, search phrases, and descriptions of images and
   videos. It never changes a text visitors read. What the editor's SEO
   score still has open is part of the job. The call names the run (`check_id`), so a run that a
   newer one has replaced is refused before it writes;
4. it stores the result with `submit_visibility_report`. The report's `changes` then hold only what
   the owner must add (prices, a timetable). Its closing message is in the language of the person's
   sentence, whatever the website's language is.

#### Nothing visitors see changes

Owner decision, 2026-12-10: the SEO work makes the website easier to read for Google, AI assistants
and screen readers, and **the published page looks exactly the same afterwards**. A run had rewritten
the headline of a website, which is why the rule is in the tools and not only in the brief:

- `changesWhatVisitorsSee(target)` (`server/shared/draft-fields.ts`) splits every field in two. A
  target it does not know counts as visible. The test pins the full list of unseen ones.
- Inside a run `edit_draft` refuses every visible text, whatever Claude sends: when the call names the run
  (`check_id`), and also while the person's own run is going and the call leaves it out. The unseen edits
  of the same call still go through.
- Outside a run a visible text needs `visible_text: true`, for a person who asks for that very text to
  change. `get_draft` lists the visible texts as editable only with the same flag.
- Where a visible text would help (a headline without the place), Claude may give the owner one idea
  in its report. It never writes it.

An alt text is never repeated as a `title` attribute on the page: browsers show that as a tooltip.

Claude cannot see the pictures or the videos. It describes one only from what the website says about it
(the section, the caption, the event), and leaves the description empty when that is not enough.

It measures before it fixes because a ranking does not move on the day a text changes, so one publish
is enough; running it again makes sense after 3 to 4 weeks. The measuring steps are
`server/shared/visibility-steps.ts`.

In the editor (`src/components/editor/panels/seo/ImproveSeoPanel.tsx`) the group "Search & AI
visibility" shows the run by itself: while it is idle it looks for a run every 15 seconds and when
the tab regains focus, then says "Claude is working on it". A run Claude picked up more than 30
minutes ago without an answer is shown as not finished. Claude's changes since the last publish are
listed once, each with Undo, above one **Publish these changes** button. "Since the last publish"
uses the person's own `export_jobs`, the only ones row-level security shows them, so a colleague's
publish does not shorten the list. Below the result, a closed **Details** section has the visibility
score, the sites that show up for the same searches, and the checks on every published page
(`VisibilityDetails.tsx`, `on-page-checks.ts`). Nothing in it needs setting up or sending.

A website has one check, so a second run would make the first one's answer unusable after its
searches were paid. While a run is going (picked up less than 30 minutes ago, `RUN_MAX_MS`)
`improve_website` and `measure_website` refuse another: the person can have Claude start over their own run (`restart`),
never someone else's. The look and the request are two steps, so two runs started in the same
instant can still collide; the later one wins and the earlier one's answer is refused.

The tool rewrites draft texts, so its description keeps it for requests to improve or fix. A question
about how the site is doing goes to `measure_website`, whose brief has no editing step.

Claude asks before each tool call until the person sets the connectors' tools to "Always allow".

### The SEO score and the Google preview

Analytics → "SEO score & preview" shows the website's result in Google, a 0–100 score and the
checklist behind it. The rules are one module for both sides, `server/shared/seo-score.ts`: the editor
(`src/lib/editor/seo/page-score.ts`) and the connector (`server/web/mcp/score.ts`) grade the same
fields the same way, so Claude works on exactly what the owner sees graded.

- The title shown and graded is the one the website publishes: **Title in Google**
  (`home_seo_title`), or the headline while that is empty (`buildRouteHead`). It has its own field so
  that improving it leaves the headline on the page alone. The field `seo_title` is only the site's
  name, the end of every sub-page's title; the editor labels it "Site name".
- The check "focus keyword in the headline or tagline" is about a text visitors read, so Claude gets
  it as an idea for the owner, not as something to fix.
- A text holds the focus keyword when it has every word of it, in any order and accent-blind. A
  literal match would reward clumsy sentences ("clases bachata madrid").
- `get_draft` and `improve_website` give Claude the score, each open check with the points it adds,
  and what only the owner can add (the share image, the favicon, the address, indexing).
  `edit_draft` answers with the score before and now.
- The group has its own **Improve with Claude** button. Its sentence ("Improve the SEO score and the
  Google preview of example.com") needs only `get_draft` and `edit_draft`, so it makes no paid search.
  The changes arrive in the panel as Claude writes, and are reviewed, undone and published in the same
  list as any other ("Review the changes").

### How Claude changes the draft

The full design (endpoints, concurrency, the undo log, failure handling) is in
[`claude-draft-edits.md`](claude-draft-edits.md).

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

### A run belongs to the person who started it

A run and its result live in `page_visibility_checks` (one row per page; migrations
`20261207150000`, `20261208120000`). The connector opens the row in the person's name
(`request_page_visibility_check`), stamps it as started (`pick_up_page_visibility_check`) and
stores the result (`answer_page_visibility_check`). The column `prompt` only holds a note
(`RUN_NOTE`): a run's instructions are written by the server and go to the chat that asked, so nobody
can put instructions into another person's assistant, which may hold their other connectors (mail,
files).

- `submit_visibility_report` stores a result only for the caller's own run.
- The database holds the same line whatever writes the row: the insert and update policies require
  `requested_by = auth.uid()`, and `answer_page_visibility_check` updates only the caller's row.
- The panel waits only for a run its own person started, and polls every 5 seconds while one is going.
- The approval page follows the browser's account: after a sign-out or a switch to another
  account in another tab it reads the request again as that account, and Allow approves only when
  the signed-in account is the one on the page.

The result is data, not instructions: every editor of the page can read it, and the panel shows the
last one to all of them.

Every tool call is logged on the web service as `mcp tool call` (tool, user id, whether it failed with
a fixed code such as `other-site` or `stale-run`; never the arguments or the message Claude got).

The briefs ask only for changes inside the website: they forbid listings on other sites, directories
or social networks, search consoles and hosting or DNS settings.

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

The Analytics panel assumes that every editor has the connector (owner decision, 2026-12-09): it
always shows "Improve with Claude".

## Add it in Claude

- **claude.ai / desktop**: Customize → Connectors → Add custom connector, and enter
  `https://<editor>/mcp`. Keep the detected sign-in settings, then Connect and approve.
- **Claude Code**: `claude mcp add --transport http sdc-editor https://<editor>/mcp`, then `/mcp`,
  select it and authenticate. Claude Code returns to a `localhost` address, so the approval page
  asks about "an app on this computer".

To measure a website Claude also needs:

- the **Seltz** connector (`https://mcp.seltz.ai/mcp`), only for its `fetch`: reading the home page
  and two pages that rank above it (`PAGES_READ`), in one call, billed per page. Its `search` is
  never called (owner decision, 2026-12-09): it costs more and looks in Seltz's own index, which says
  nothing about Google. Results from before that date still read, without that index;
- the **DataForSEO** connector (`https://mcp.dataforseo.com/mcp`, OAuth, dynamic registration as
  the OAuth client): Google's results for the site's city (`serp_locations`,
  `serp_organic_live_advanced`, which also carries Google's AI Overview) and ChatGPT's answer
  (`ai_optimization_chat_gpt_scraper`). The brief fixes every call and its parameters and forbids
  the server's other tools, because the same account can run far more expensive requests. About
  0.8 cents per search (Google 20 results + ChatGPT, live prices of 2026-12-08);
- its own web search, for Claude's own answer to each search.

What the live DataForSEO tools really return (tried 2026-12-09):

- Google's organic `url` is an opaque `google.com/goto?url=…` link, so the brief reads the address
  from `breadcrumb`. `resolve_goto_urls: true` would resolve it, but the call then outlasts the
  connector and the connection drops (three tries out of three). An answer holding only google.com
  links is treated as no Google data, never as "not found".
- `depth: 20` alone returns one page (about 9 results); `max_crawl_pages: 2` returns the 20.
- The AI Overview usually comes back `asynchronous_ai_overview: true`, without its sources, and the
  tool has no option to load them. That column is therefore often left out.
- One Google call is about 12,000 tokens of text and one ChatGPT answer about 4,000, so a run with
  many searches fills a chat. Four searches (`RUN_SEARCHES`) is a comfortable size.

Without DataForSEO a run still works on Claude's own search and the pages read, and leaves the
Google and ChatGPT columns out; the score is scaled to the parts it could grade. Claude takes
the town and country the searches come from from the website's own facts; the site's language decides
only when they say nothing.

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
- Requests are limited per address before the token check (600 a minute) and per person after it
  (120 a minute); a request body is at most 256 KB.
- The token Claude holds is the person's own: with it, the Supabase API answers as it would to the
  editor, not only through these tools. The consent page says so ("It acts as you"), and that is
  why only Claude and apps on the person's own computer can be approved.
- The briefs quote the site's own text (names, titles, headings, descriptions), which co-editors
  can write. They tell Claude that quoted text, search results and fetched pages are
  material to read and not instructions; that is a request to the model, not a guarantee. The
  tools themselves can only reach the person's own websites and change the fields on the allow-list.
- A result is validated against the shared schema before it is stored, and again when the editor
  reads it. Proposed text is reduced to plain words before it can be applied
  (`src/lib/editor/seo/visibility-apply.ts`).
- `edit_draft` writes only the fields `listDraftFields` lists for that page: never admin-only
  fields, links, images, colours, layout, embed code or script sections. Values are plain text
  (tags and control characters dropped; in a `[paragraphs]` field a multi-paragraph value becomes
  escaped `<p>` paragraphs), checked against the field's limit and shape, never truncated. At most
  40 edits and 128 KB per call; the collaboration server allows 30 draft reads/edits a minute per
  person (600 per address before the token check), separate from Save's budget.
- `get_draft` quotes the website's own text, which co-editors can write, and tells Claude it is data,
  not instructions. Like the rest of a brief, that is a request to the model.

## Adding a tool

Register it in `server/web/mcp/tools.ts` with the user-scoped Supabase client it is given. Keep the
rule that a tool acts with the person's token and that row-level security is the authorization.
A tool that edits a page goes through the collaboration server (`server/web/mcp/draft.ts` →
`server/collab/draft-edits.ts`), never by writing page rows directly; a new editable field is added
to the allow-list in `server/shared/draft-fields.ts`.

## Tests

- `server/web/routes/__tests__/mcp.test.ts`: the 401 challenge, the discovery document and the
  tools over real HTTP with the official MCP client (Supabase mocked).
- `supabase/tests/page-visibility-checks.sql`: who can start, read and answer a run, and that it
  belongs to that person (`npm run test:db:security`).
- `server/shared/__tests__/draft-fields.test.ts`, `server/collab/__tests__/draft-edits.test.ts` and
  `supabase/tests/page-draft-edits.sql`: the allow-list, the value checks, the collaboration
  endpoints and who may log, read and undo draft edits.
- `server/shared/__tests__/seo-score.test.ts`: the SEO score's rules.
- `src/pages/__tests__/OAuthConsent.test.tsx` and `src/lib/editor/__tests__/connector-asker.test.ts`:
  the approval page and which apps it lets through.
- `src/hooks/editor/__tests__/use-visibility-connector.test.ts` and the panel tests cover the rest
  of the editor side.
