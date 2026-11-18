// @ts-check
// server.js: scheduled blog posts. A post published in the editor with a future date goes
// live here at that time, with no republish. Assembly contract: core.mjs.
/** @import { ScheduledBlogEntry } from "./types.js" */
import { __dirname, app, path, readFileSync } from "./core.mjs";
import { distPath } from "./wristband-profile.mjs";

// ---SERVER_PART:scheduled-blog---
// Scheduled blog posts (editor: Blog → a post's "Publish on" date in the future). The
// export keeps them OUT of the site bundle and bakes them here (SCHEDULED_BLOG, built by
// scheduledBlogServerEntries in scaffold.ts); their pages are prerendered into
// dist-scheduled/, which is never served as static files. Every request compares the clock
// with each post's time, so from `at` on:
//  - /blog/<slug> serves its prerendered page (before then: the 404 page, never cached, so
//    a CDN cannot keep the 404 once the post is out);
//  - /api/blog/released lists it (the site merges it into its posts: released-blog-posts.ts);
//  - sitemap.xml and llms.txt list it like a published post.
// `[]` (no scheduled posts in this build) registers no route at all.
/** @type {ScheduledBlogEntry[]} */
const SCHEDULED_BLOG = /*SCAFFOLD:SCHEDULED_BLOG*/ [];
const scheduledBlogPath = path.join(__dirname, "dist-scheduled");

/** The posts out by `now`, newest first. */
/** @param {number} now @returns {ScheduledBlogEntry[]} */
function releasedScheduledPosts(now) {
  return SCHEDULED_BLOG.filter(function (entry) { return entry.at <= now; })
    .sort(function (a, b) { return b.at - a.at; });
}

/** A dist/ text file (sitemap.xml, llms.txt), read once; null when the build has none. */
/** @type {Map<string, string | null>} */
const scheduledBlogFiles = new Map();
/** @param {string} name @returns {string | null} */
function distText(name) {
  if (!scheduledBlogFiles.has(name)) {
    let text = null;
    try { text = readFileSync(path.join(distPath, name), "utf8"); } catch { text = null; }
    scheduledBlogFiles.set(name, text);
  }
  return scheduledBlogFiles.get(name) ?? null;
}

if (SCHEDULED_BLOG.length > 0) {
  app.get("/api/blog/released", function (_req, res) {
    res.setHeader("Cache-Control", "no-cache");
    res.json(releasedScheduledPosts(Date.now()).map(function (entry) { return entry.post; }));
  });

  app.get(/^\/blog\/([^/]+)\/?$/, function (req, res, next) {
    let slug = "";
    try { slug = decodeURIComponent(String(req.params[0] || "")); } catch { return next(); }
    const entry = SCHEDULED_BLOG.find(function (e) { return e.slug === slug; });
    if (!entry) return next();
    if (entry.at > Date.now()) {
      const notYet = { root: distPath, headers: { "Cache-Control": "no-store" } };
      return res.status(404).sendFile("404.html", notYet, function (err) {
        if (err) res.status(404).send("Not found");
      });
    }
    const page = { root: scheduledBlogPath, headers: { "Cache-Control": "no-cache" } };
    res.sendFile(path.join("blog", entry.slug, "index.html"), page, function (err) {
      if (err) next();
    });
  });

  // sitemap.xml: each released post's <url> before </urlset>.
  app.get("/sitemap.xml", function (_req, res, next) {
    const xml = distText("sitemap.xml");
    if (xml === null || !xml.includes("</urlset>")) return next();
    const extra = releasedScheduledPosts(Date.now()).map(function (e) { return e.sitemap; }).filter(Boolean);
    res.setHeader("Cache-Control", "no-cache");
    res.type("application/xml").send(extra.length ? xml.replace("</urlset>", function () { return extra.join("\n") + "\n</urlset>"; }) : xml);
  });

  // llms.txt: each released post's line right under the "- [Blog](…)" line.
  app.get("/llms.txt", function (_req, res, next) {
    const text = distText("llms.txt");
    if (text === null) return next();
    const extra = releasedScheduledPosts(Date.now()).map(function (e) { return e.llms; }).filter(Boolean);
    const at = text.indexOf("\n- [Blog](");
    const lineEnd = at === -1 ? -1 : text.indexOf("\n", at + 1);
    res.setHeader("Cache-Control", "no-cache");
    res.type("text/plain").send(extra.length && lineEnd !== -1
      ? text.slice(0, lineEnd + 1) + extra.join("\n") + "\n" + text.slice(lineEnd + 1)
      : text);
  });
}
