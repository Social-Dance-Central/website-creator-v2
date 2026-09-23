/**
 * @file scripts/wordpress-import/build-site.mjs
 * @description Phase 2: assemble the normalized model (model.json) into a single
 * App `Page` object — the shape the editor stores (one pages_v2 row + a flat
 * sections[] array where sub-pages are `metadata`/nav nodes). Pure/offline.
 * CLI writes `.context/terralivre/site.page.json`.
 *
 * Structure produced:
 *   - Home = WP page 72 → its content sections attach to the Main page
 *     (assignToMain: navigation_mode "hidden", hidden_location "main").
 *   - Each menu page → a `metadata` page node (navigation_mode "page",
 *     page_slug), nested via parent_section_id following the WP menu tree; its
 *     content sections attach with assignToPageNode (hidden/parent/hidden_parent_id).
 *   - Duplicate menu entries to an already-placed page + custom internal links →
 *     `metadata` external nodes (navigation_mode "external", content.external_url).
 *   - External links (Instagram, Google Maps) → external nodes (new tab).
 *   - Blog page (75) → page node slug "blog" + a native `blog` section.
 *   - Usable pages absent from the menu → hidden page nodes (own URL, not in nav).
 *
 * The nav-placement patches are inlined (verbatim) from src/lib/page-nodes.ts
 * (newPageNodeOverrides / assignToMainPatch / assignToPageNodePatch) so this stays
 * a dependency-free .mjs step.
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { blocksToSections } from "./blocks-to-sections.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const MODEL = resolve(REPO_ROOT, ".context/terralivre/model.json");
const OUT = resolve(REPO_ROOT, ".context/terralivre/site.page.json");

const HOME_ID = "72";
const BLOG_ID = "75";
const SKIP_IDS = new Set(["2", "344", "1549", "4499"]); // Inicio(query-only), draft, cookie-stub, private
const SITE_ORIGIN = "https://terralivreresort.com";

// Terra Livre brand assets (original WP URLs; migrated to R2 alongside everything else).
export const BRAND = {
  logo: "https://terralivreresort.com/wp-content/uploads/2023/01/logo-definitivo.png",
  favicon: "https://terralivreresort.com/wp-content/uploads/2023/01/logo-icono.png",
  heroImage: "https://terralivreresort.com/wp-content/uploads/2023/02/Banner-low.png",
};

// ── nav-placement patches (verbatim from src/lib/page-nodes.ts) ────────────────
const assignToMain = () => ({
  navigation_mode: "hidden", hidden_location: "main",
  hidden_parent_id: undefined, page_slug: undefined, parent_section_id: undefined,
});
const assignToPageNode = (nodeId) => ({
  navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: nodeId,
  page_slug: undefined, parent_section_id: undefined,
});
const pageNodeOverrides = (slug, parentId) => ({
  navigation_mode: "page", page_slug: slug, parent_section_id: parentId,
});
const externalNodeOverrides = (url, parentId, newTab) => ({
  navigation_mode: "external", parent_section_id: parentId,
  content: { external_url: url, external_new_tab: !!newTab },
});

function isExternalUrl(url) {
  if (!url) return false;
  if (url.startsWith(SITE_ORIGIN)) return false;
  return /^https?:\/\//.test(url);
}

export function buildSite(model) {
  const pageById = Object.fromEntries(model.pages.map((p) => [p.id, p]));
  const usable = model.pages.filter(
    (p) => p.status === "publish" && p.slug && p.html.trim().length > 120 && !SKIP_IDS.has(p.id),
  );
  const usableIds = new Set(usable.map((p) => p.id));

  const sections = [];
  const allWarnings = [];
  const allMedia = new Set();
  let order = 0;
  const nextOrder = () => order++;

  const pushContent = (rawSections, placement, pageId) => {
    for (const s of rawSections) {
      sections.push({ ...s, ...placement, sort_order: nextOrder() });
    }
    if (pageId) placedContent.add(pageId);
  };
  const placedContent = new Set();

  // Convert a WP page's blocks; collect media + warnings tagged by page.
  const convert = (page) => {
    const { sections: secs, mediaUrls, warnings } = blocksToSections(page.html);
    mediaUrls.forEach((u) => allMedia.add(u));
    warnings.forEach((w) => allWarnings.push(`[${page.id} ${page.title.slice(0, 30)}] ${w}`));
    return secs;
  };

  // 1) HOME (page 72) → main content. Drop the top banner image — it becomes the
  // page hero (BRAND.heroImage) so it doesn't render twice.
  const home = pageById[HOME_ID];
  if (home) {
    const homeSecs = convert(home).filter(
      (s) => !(s.type === "image" && s.content?.image === BRAND.heroImage),
    );
    pushContent(homeSecs, assignToMain(), HOME_ID);
  }

  // 2) Resolve the canonical menu item per page (prefer a top-level entry).
  const canonicalMenuByPage = {};
  for (const it of model.menu) {
    if (it.object !== "page") continue;
    const pid = it.objectId;
    if (!usableIds.has(pid) || pid === HOME_ID) continue;
    const cur = canonicalMenuByPage[pid];
    if (!cur || (it.parentMenuId === "0" && cur.parentMenuId !== "0")) {
      canonicalMenuByPage[pid] = it;
    }
  }

  // 3) Walk the menu tree in order, creating nodes. menuItemId → created section id.
  const nodeIdByMenuItem = {};
  const childrenByParent = {};
  for (const it of model.menu) (childrenByParent[it.parentMenuId] ||= []).push(it);
  const takenSlugs = new Set();

  const walkMenu = (parentMenuId, parentNodeId) => {
    for (const it of childrenByParent[parentMenuId] || []) {
      const nodeId = randomUUID();
      let node = null;

      if (it.object === "page" && usableIds.has(it.objectId)) {
        const page = pageById[it.objectId];
        const isCanonical = canonicalMenuByPage[it.objectId] === it;
        const navLabel = it.title || page.title;
        if (isCanonical && it.objectId !== BLOG_ID) {
          const slug = uniqueSlug(page.slug, takenSlugs);
          node = metaNode(nodeId, navLabel, pageNodeOverrides(slug, parentNodeId));
          sections.push({ ...node, sort_order: nextOrder() });
          pushContent(convert(page), assignToPageNode(nodeId), page.id);
        } else if (it.objectId === BLOG_ID && isCanonical) {
          const slug = uniqueSlug("blog", takenSlugs);
          node = metaNode(nodeId, navLabel || "Blog", pageNodeOverrides(slug, parentNodeId));
          sections.push({ ...node, sort_order: nextOrder() });
          pushBlogSection(nodeId);
          placedContent.add(BLOG_ID);
        } else {
          // Duplicate reference → internal link node to the page's canonical slug.
          const canonicalSlug = slugForPage(it.objectId);
          node = metaNode(nodeId, navLabel, externalNodeOverrides(`/${canonicalSlug}`, parentNodeId, false));
          sections.push({ ...node, sort_order: nextOrder() });
        }
      } else if (it.type === "custom" && isExternalUrl(it.url)) {
        node = metaNode(nodeId, it.title, externalNodeOverrides(it.url, parentNodeId, true));
        sections.push({ ...node, sort_order: nextOrder() });
      } else if (it.type === "custom" && it.url && it.url.startsWith(SITE_ORIGIN)) {
        const path = it.url.slice(SITE_ORIGIN.length) || "/";
        if (path === "/" || path === "") {
          // "Inicio" root link — handled by show_home_nav_link; skip node.
        } else {
          node = metaNode(nodeId, it.title, externalNodeOverrides(path.replace(/\/$/, ""), parentNodeId, false));
          sections.push({ ...node, sort_order: nextOrder() });
        }
      }

      if (node) nodeIdByMenuItem[it.id] = nodeId;
      // Recurse (children nest under this node, or under parent if this item was skipped).
      walkMenu(it.id, node ? nodeId : parentNodeId);
    }
  };

  // slugForPage must resolve a page's assigned slug — precompute canonical slugs.
  const slugByPage = {};
  function slugForPage(pid) {
    return slugByPage[pid] || (pageById[pid] ? pageById[pid].slug : pid);
  }
  // Pre-assign canonical slugs so duplicate-link nodes can target them.
  for (const pid of Object.keys(canonicalMenuByPage)) {
    if (pid === BLOG_ID) slugByPage[pid] = "blog";
    else slugByPage[pid] = pageById[pid].slug;
  }

  function uniqueSlug(base, taken) {
    let slug = base;
    let n = 2;
    while (taken.has(slug)) slug = `${base}-${n++}`;
    taken.add(slug);
    return slug;
  }

  function pushBlogSection(nodeId) {
    sections.push({
      id: randomUUID(),
      label: "Blog",
      show: true,
      sort_order: nextOrder(),
      layout: "full-width",
      type: "blog",
      content: { blogLayout: "grid", showViewAll: true, title: "Día a día" },
      ...assignToPageNode(nodeId),
    });
  }

  walkMenu("0", undefined);

  // 4) Usable pages NOT placed anywhere → hidden pages (own URL, absent from nav).
  for (const page of usable) {
    if (page.id === HOME_ID || placedContent.has(page.id)) continue;
    const nodeId = randomUUID();
    const slug = uniqueSlug(page.slug, takenSlugs);
    sections.push({
      ...metaNode(nodeId, page.title, {
        navigation_mode: "hidden", hidden_location: "page", page_slug: slug,
      }),
      sort_order: nextOrder(),
    });
    pushContent(convert(page), assignToPageNode(nodeId), page.id);
  }

  // 5) Rewrite internal WP links (absolute → editor-relative "/slug").
  const knownSlugs = new Set(sections.map((s) => s.page_slug).filter(Boolean));
  rewriteInternalLinks(sections, knownSlugs);

  // 6) Page-level fields.
  const social = model.menu
    .filter((it) => /instagram|facebook|twitter|tiktok|youtube/i.test(it.url))
    .map((it) => ({ platform: platformOf(it.url), url: it.url }));

  const page = {
    id: randomUUID(),
    // Placeholder — the seeder overwrites owner_id with the real admin uid.
    owner_id: "00000000-0000-0000-0000-000000000000",
    version: 2,
    slug: "terralivreresort",
    title: model.site.title,
    status: "draft",
    default_language: "es",
    enabled_languages: ["es"],
    // Branding — Terra Livre logo/favicon/hero banner (NOT the Social Dance Central
    // defaults) and drop the "Powered by Social Dance Central" footer badge.
    logo: BRAND.logo,
    logo_alt: "Terra Livre Resort",
    favicon: BRAND.favicon,
    show_footer_branding: false,
    business_name: "Terra Livre Resort",
    business_tagline: model.site.description,
    // Hero = the real WP top banner (which carries its own text), shown cleanly
    // without overlaid title/tagline/logo. Tunable in editor review.
    hero_image: BRAND.heroImage,
    hero_image_alt: "Terra Livre Resort - Ocio en Talavera de la Reina",
    hero_layout: "centered",
    hero_height: "large",
    show_hero_logo: false,
    show_hero_title: false,
    show_hero_tagline: false,
    tagline: model.site.description,
    show_home_nav_link: true,
    home_nav_label: "Inicio",
    social_links: social,
    seo_title: home?.seo?.title || model.site.title,
    seo_description: home?.seo?.description || model.site.description,
    seo_image: BRAND.heroImage,
    sections,
  };

  return { page, warnings: allWarnings, media: [...allMedia] };
}

function metaNode(id, label, overrides) {
  return {
    id,
    label: label || "Página",
    show: true,
    layout: "card",
    type: "metadata",
    content: {},
    ...overrides,
  };
}

function platformOf(url) {
  if (/instagram/i.test(url)) return "instagram";
  if (/facebook/i.test(url)) return "facebook";
  if (/tiktok/i.test(url)) return "tiktok";
  if (/youtube/i.test(url)) return "youtube";
  if (/twitter|x\.com/i.test(url)) return "twitter";
  return "website";
}

/** Replace absolute internal WP links with editor-relative "/slug" in-place. */
function rewriteInternalLinks(sections, knownSlugs) {
  const replaceIn = (str) => {
    if (typeof str !== "string" || !str.includes(SITE_ORIGIN)) return str;
    let out = str;
    // For each absolute link to a known slug, collapse to "/slug".
    out = out.replace(
      new RegExp(`${SITE_ORIGIN.replace(/[.]/g, "\\.")}/([a-z0-9-]+)/?`, "gi"),
      (whole, slug) => (knownSlugs.has(slug) ? `/${slug}` : whole),
    );
    return out;
  };
  const walk = (v) => {
    if (typeof v === "string") return replaceIn(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      for (const k of Object.keys(v)) v[k] = walk(v[k]);
      return v;
    }
    return v;
  };
  for (const s of sections) {
    if (s.content) s.content = walk(s.content);
  }
}

// ── CLI ──────────────────────────────────────────────────────────────────────
if (import.meta.url === `file://${process.argv[1]}`) {
  const model = JSON.parse(readFileSync(MODEL, "utf8"));
  const { page, warnings, media } = buildSite(model);
  writeFileSync(OUT, JSON.stringify(page, null, 2));
  const nodes = page.sections.filter((s) => s.type === "metadata");
  const byType = {};
  for (const s of page.sections) byType[s.type] = (byType[s.type] || 0) + 1;
  console.log(`Built site page "${page.title}"`);
  console.log(`  total sections: ${page.sections.length}`);
  console.log(`  page/nav nodes: ${nodes.length}`);
  console.log(`  section types:  ${JSON.stringify(byType)}`);
  console.log(`  media urls:     ${media.length}`);
  console.log(`  warnings:       ${warnings.length}`);
  console.log(`→ wrote ${OUT}`);
}
