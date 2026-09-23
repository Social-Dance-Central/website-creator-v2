/**
 * @file scripts/wordpress-import/parse-wxr.mjs
 * @description Phase 1 of the Terra Livre WordPress migration: parse the WordPress
 * eXtended RSS (WXR) export into a normalized, builder-agnostic model. Pure/offline
 * (no DB, no network). CLI writes `.context/terralivre/model.json`.
 *
 * The model it emits:
 *   {
 *     site:  { title, description, link, language, baseUrl },
 *     pages: [{ id, parent, menuOrder, status, title, slug, link, html, seo }],
 *     posts: [{ id, status, title, slug, link, date, html, excerpt, seo,
 *               featuredImageId, categories, tags }],
 *     attachments: { [id]: { id, url, file, alt, title, mime } },
 *     menu:  [{ id, order, parentMenuId, title, type, object, objectId, url }],
 *   }
 *
 * `seo` pulls AIOSEO postmeta (_aioseo_title / _aioseo_description). `html` is the
 * raw Gutenberg block markup (content:encoded) — the block→section mapper
 * (blocks-to-sections.mjs) consumes it next.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { XMLParser } from "fast-xml-parser";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const DEFAULT_XML = resolve(
  REPO_ROOT,
  ".context/attachments/wx8eFD/terralivreresort.WordPress.2026-09-22.xml",
);
const OUT = resolve(REPO_ROOT, ".context/terralivre/model.json");

/** Coerce fast-xml-parser scalar/CDATA output to a plain string. */
function str(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  // CDATA / entity nodes are returned as-is with default options; objects with a
  // "#text" fall through here.
  if (typeof v === "object" && "#text" in v) return String(v["#text"] ?? "");
  return String(v);
}

/** Always return an array for a possibly-single / possibly-absent XML child. */
function arr(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Index an item's <wp:postmeta> into a { key: value } map. */
function metaMap(item) {
  const out = {};
  for (const pm of arr(item["wp:postmeta"])) {
    out[str(pm["wp:meta_key"])] = str(pm["wp:meta_value"]);
  }
  return out;
}

function extractSeo(meta) {
  const seo = {};
  if (meta["_aioseo_title"]) seo.title = meta["_aioseo_title"];
  if (meta["_aioseo_description"]) seo.description = meta["_aioseo_description"];
  if (meta["_aioseo_keywords"]) seo.keywords = meta["_aioseo_keywords"];
  if (meta["_aioseo_og_title"]) seo.ogTitle = meta["_aioseo_og_title"];
  if (meta["_aioseo_og_description"]) seo.ogDescription = meta["_aioseo_og_description"];
  return seo;
}

export function parseWxr(xml) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    // Keep CDATA merged into the element's string value (default behavior),
    // trim nothing so block markup whitespace survives.
    trimValues: false,
    processEntities: true,
    parseTagValue: false, // keep everything as strings (ids stay exact)
  });
  const doc = parser.parse(xml);
  const channel = doc?.rss?.channel ?? {};

  const site = {
    title: str(channel.title),
    description: str(channel.description),
    link: str(channel.link),
    language: str(channel.language) || "es",
    baseUrl: str(channel["wp:base_site_url"]) || str(channel.link),
  };

  const items = arr(channel.item);
  const pages = [];
  const posts = [];
  const attachments = {};
  const menu = [];

  for (const it of items) {
    const type = str(it["wp:post_type"]);
    const id = str(it["wp:post_id"]);
    const status = str(it["wp:status"]);
    const title = str(it.title);
    const slug = str(it["wp:post_name"]);
    const link = str(it.link);
    const html = str(it["content:encoded"]);
    const excerpt = str(it["excerpt:encoded"]);
    const meta = metaMap(it);

    if (type === "page") {
      pages.push({
        id,
        parent: str(it["wp:post_parent"]) || "0",
        menuOrder: Number(str(it["wp:menu_order"]) || "0"),
        status,
        title,
        slug,
        link,
        html,
        featuredImageId: meta["_thumbnail_id"] || null,
        seo: extractSeo(meta),
      });
    } else if (type === "post") {
      posts.push({
        id,
        status,
        title,
        slug,
        link,
        date: str(it["wp:post_date"]),
        html,
        excerpt,
        featuredImageId: meta["_thumbnail_id"] || null,
        categories: arr(it.category)
          .filter((c) => str(c["@_domain"]) === "category")
          .map((c) => str(c["@_nicename"]) || str(c)),
        tags: arr(it.category)
          .filter((c) => str(c["@_domain"]) === "post_tag")
          .map((c) => str(c["@_nicename"]) || str(c)),
        seo: extractSeo(meta),
      });
    } else if (type === "attachment") {
      const file = meta["_wp_attached_file"] || "";
      attachments[id] = {
        id,
        url: str(it["wp:attachment_url"]),
        file,
        alt: meta["_wp_attachment_image_alt"] || "",
        title,
        mime: str(it["wp:post_mime_type"]),
      };
    } else if (type === "nav_menu_item") {
      menu.push({
        id,
        order: Number(str(it["wp:menu_order"]) || "0"),
        parentMenuId: meta["_menu_item_menu_item_parent"] || "0",
        title,
        type: meta["_menu_item_type"] || "",
        object: meta["_menu_item_object"] || "",
        objectId: meta["_menu_item_object_id"] || "",
        url: meta["_menu_item_url"] || "",
      });
    }
  }

  pages.sort((a, b) => a.menuOrder - b.menuOrder || Number(a.id) - Number(b.id));
  menu.sort((a, b) => a.order - b.order);

  return { site, pages, posts, attachments, menu };
}

// ── CLI ──────────────────────────────────────────────────────────────────────
if (import.meta.url === `file://${process.argv[1]}`) {
  const xmlPath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : DEFAULT_XML;
  const xml = readFileSync(xmlPath, "utf8");
  const model = parseWxr(xml);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(model, null, 2));
  const usablePages = model.pages.filter(
    (p) => p.status === "publish" && p.slug && p.html.trim().length > 120,
  );
  console.log(`Parsed ${xmlPath}`);
  console.log(`  site:        ${model.site.title} (${model.site.language})`);
  console.log(`  pages:       ${model.pages.length} (${usablePages.length} publish+usable)`);
  console.log(`  posts:       ${model.posts.length}`);
  console.log(`  attachments: ${Object.keys(model.attachments).length}`);
  console.log(`  menu items:  ${model.menu.length}`);
  console.log(`→ wrote ${OUT}`);
}
