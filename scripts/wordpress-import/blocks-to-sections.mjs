/**
 * @file scripts/wordpress-import/blocks-to-sections.mjs
 * @description Phase 1 core: map Gutenberg (WP block-editor) markup → the editor's
 * native section objects. Pure/offline. Two exports:
 *   - parseBlocks(html)              → block tree
 *   - blocksToSections(html, ctx)    → { sections, mediaUrls, warnings }
 *
 * `sections` are App `Section` objects WITHOUT navigation/design placement — the
 * site-assembler (build-site.mjs) assigns sort_order placement + nav fields
 * (assignToMainPatch / assignToPageNodePatch). Content is the per-type `content`
 * bag (camelCase) matching src/schemas/section-content.ts. `mediaUrls` are every
 * wp-content/uploads URL referenced (for the R2 migration step). `warnings` records
 * lossy conversions (columns flattened, shortcodes dropped, unknown blocks).
 *
 * Mapping (see the migration plan's block→section table):
 *   paragraph/heading/list (consecutive run) → one `about` (rich HTML in content.text)
 *   image                                    → `image`
 *   jetpack/tiled-gallery, gallery           → `enhanced_gallery`
 *   embed (YouTube/Vimeo)                    → `html_block` (responsive iframe)
 *   buttons/button                           → `button`
 *   jetpack/whatsapp-button                  → `button` (buttonType=whatsapp)
 *   jetpack/contact-form                     → `form`
 *   file (PDF)                               → `downloads`
 *   table / html / core-embed(other)         → `html_block`
 *   columns/column/group/cover/details/…     → FLATTEN (recurse; warn)
 *   separator/spacer                         → drop
 *   shortcode [trustindex]/[ninja_tables]    → drop/placeholder (warn)
 */
import { randomUUID } from "node:crypto";
import { JSDOM } from "jsdom";

const UPLOADS_RE = /https?:\/\/[^\s"'<>()]+\/wp-content\/uploads\/[^\s"'<>()]+/gi;

/** Parse Gutenberg block markup into a tree of { name, attrs, innerHtml, innerBlocks }. */
export function parseBlocks(html) {
  // Token stream: block delimiters + the raw HTML slices between them.
  const DELIM = /<!--\s*(\/?)wp:([a-z0-9/-]+)(\s+(\{[\s\S]*?\}))?\s*(\/)?\s*-->/g;
  const root = { name: "#root", attrs: {}, innerHtml: "", innerBlocks: [] };
  const stack = [root];
  let last = 0;
  let m;
  const pushHtml = (text) => {
    if (!text) return;
    stack[stack.length - 1].innerHtml += text;
  };
  while ((m = DELIM.exec(html))) {
    pushHtml(html.slice(last, m.index));
    last = DELIM.lastIndex;
    const [, closing, name, , attrJson, selfClose] = m;
    if (closing) {
      // Close the nearest matching open block.
      if (stack.length > 1) stack.pop();
      continue;
    }
    let attrs = {};
    if (attrJson) {
      try {
        attrs = JSON.parse(attrJson);
      } catch {
        attrs = {};
      }
    }
    const block = { name, attrs, innerHtml: "", innerBlocks: [] };
    stack[stack.length - 1].innerBlocks.push(block);
    if (!selfClose) stack.push(block);
  }
  pushHtml(html.slice(last));
  return root.innerBlocks;
}

const frag = (html) => new JSDOM(`<body>${html || ""}</body>`).window.document.body;

const TEXT_BLOCKS = new Set(["paragraph", "heading", "list", "quote", "pullquote", "verse"]);
const FLATTEN_BLOCKS = new Set([
  "columns", "column", "group", "details", "jetpack/send-a-message",
  "media-text", "jetpack/layout-grid", "jetpack/layout-grid-column",
]);
const DROP_BLOCKS = new Set(["separator", "spacer", "social-links", "social-link",
  "navigation", "navigation-link", "query-pagination", "query-pagination-next",
  "query-pagination-previous", "post-terms", "jetpack/subscriptions",
  // Blog-loop blocks: the assembler adds a native `blog` section for the blog page,
  // so the WP query/post-template scaffolding is dropped rather than flattened.
  "query", "post-template", "post-content", "post-title", "post-date",
  "post-excerpt", "post-featured-image", "post-author", "read-more",
  "jetpack/rating-star"]);

function collectUploads(str, sink) {
  if (!str) return;
  for (const u of str.matchAll(UPLOADS_RE)) sink.add(u[0]);
}

/** True if an innerHtml has no visible text and no media. */
function isEmptyHtml(html) {
  if (!html) return true;
  const b = frag(html);
  const text = (b.textContent || "").replace(/\u00A0/g, " ").trim();
  const hasMedia = b.querySelector("img,iframe,video,audio,a[href]");
  return text.length === 0 && !hasMedia;
}

export function blocksToSections(html) {
  const blocks = parseBlocks(html);
  const mediaUrls = new Set();
  const warnings = [];
  const sections = [];
  let textBuf = [];

  const mkSection = (type, content) => ({
    id: randomUUID(),
    label: content.title || type,
    show: true,
    sort_order: 0, // placeholder; assembler renumbers
    layout: "card",
    type,
    content,
  });

  const flushText = () => {
    if (textBuf.length === 0) return;
    const htmlStr = textBuf.join("\n").trim();
    textBuf = [];
    if (isEmptyHtml(htmlStr)) return;
    collectUploads(htmlStr, mediaUrls);
    sections.push({
      ...mkSection("about", { text: htmlStr, alignment: "left" }),
      label: "Texto",
    });
  };

  const walk = (list) => {
    for (const b of list) {
      const name = b.name;
      if (TEXT_BLOCKS.has(name)) {
        if (!isEmptyHtml(b.innerHtml)) textBuf.push(b.innerHtml.trim());
        continue;
      }
      if (DROP_BLOCKS.has(name)) continue;
      if (FLATTEN_BLOCKS.has(name)) {
        if (b.innerBlocks.length > 0) {
          if (name === "columns" || name === "media-text") {
            warnings.push(`flattened multi-column layout (${name}) to a vertical stack`);
          }
          walk(b.innerBlocks);
        } else if (!isEmptyHtml(b.innerHtml)) {
          textBuf.push(b.innerHtml.trim());
        }
        continue;
      }

      // Non-text, non-container block → flush any pending text first.
      flushText();

      switch (name) {
        case "image": {
          const body = frag(b.innerHtml);
          const img = body.querySelector("img");
          if (!img) break;
          const src = img.getAttribute("src") || "";
          collectUploads(src, mediaUrls);
          const align = b.attrs?.align;
          const fullWidth = align === "full" || align === "wide";
          const link = body.querySelector("a");
          const s = mkSection("image", {
            image: src,
            altText: img.getAttribute("alt") || "",
            caption: (body.querySelector("figcaption")?.textContent || "").trim() || undefined,
            alignment: fullWidth ? "center" : align === "left" ? "left" : align === "right" ? "right" : "center",
          });
          if (link?.getAttribute("href")) {
            s.content.linkType = "url";
            s.content.linkTarget = link.getAttribute("href");
          }
          if (fullWidth) s.layout = "full-width";
          s.label = "Imagen";
          sections.push(s);
          break;
        }
        case "gallery":
        case "jetpack/tiled-gallery": {
          const body = frag(b.innerHtml);
          const seen = new Set();
          const images = [];
          for (const img of body.querySelectorAll("img")) {
            const url = img.getAttribute("src") || img.getAttribute("data-orig-file") || "";
            if (!url || seen.has(url)) continue;
            seen.add(url);
            collectUploads(url, mediaUrls);
            images.push({ id: randomUUID(), url, altText: img.getAttribute("alt") || "" });
          }
          if (images.length === 0) break;
          const s = mkSection("enhanced_gallery", {
            enhancedGalleryImages: images,
            enhancedGalleryLayout: "justified",
            enhancedGalleryShowCaptions: false,
          });
          s.label = "Galería";
          s.layout = "full-width";
          sections.push(s);
          break;
        }
        case "embed":
        case "core-embed/youtube":
        case "core/embed": {
          const url =
            b.attrs?.url ||
            (frag(b.innerHtml).textContent || "").trim().split(/\s+/).find((t) => /^https?:/.test(t)) ||
            "";
          const embedHtml = youtubeEmbedHtml(url);
          if (!embedHtml) {
            warnings.push(`unsupported embed dropped: ${url || "(no url)"}`);
            break;
          }
          const s = mkSection("html_block", { htmlContent: embedHtml, htmlBlockAlignment: "center" });
          s.label = "Vídeo";
          s.layout = "full-width";
          sections.push(s);
          break;
        }
        case "buttons": {
          // A row of buttons → one button section each (assembler keeps order).
          for (const inner of b.innerBlocks) {
            const s = buttonSection(inner, mediaUrls);
            if (s) sections.push(s);
          }
          break;
        }
        case "button": {
          const s = buttonSection(b, mediaUrls);
          if (s) sections.push(s);
          break;
        }
        case "jetpack/whatsapp-button": {
          const phone =
            [b.attrs?.countryCode, b.attrs?.phoneNumber].filter(Boolean).join("") ||
            b.attrs?.phoneNumber ||
            "";
          const label = decodeAttrText(b.attrs?.buttonText) || "WhatsApp";
          const s = mkSection("button", {
            buttonLabel: label,
            buttonType: "whatsapp",
            buttonTarget: String(phone),
            buttonStyle: "solid",
            buttonAlignment: "center",
          });
          s.label = "WhatsApp";
          sections.push(s);
          break;
        }
        case "jetpack/contact-form": {
          sections.push(contactFormSection(b));
          break;
        }
        case "file": {
          const body = frag(b.innerHtml);
          const href = b.attrs?.href || body.querySelector("a[href]")?.getAttribute("href") || "";
          if (!href) break;
          collectUploads(href, mediaUrls);
          const fileName = decodeURIComponent(href.split("/").pop() || "archivo.pdf");
          const linkText = (body.querySelector("a")?.textContent || "").trim();
          const s = mkSection("downloads", {
            files: [{
              id: randomUUID(),
              url: href,
              name: linkText || fileName,
              fileName,
              fileType: href.toLowerCase().endsWith(".pdf") ? "application/pdf" : undefined,
            }],
          });
          s.label = "Descargas";
          sections.push(s);
          break;
        }
        case "cover": {
          // Cover = a background image with overlaid inner content. Capture the
          // background as a full-width image (WP drops it via attrs.url / inner img),
          // then flatten the inner blocks so the overlaid text/buttons survive.
          const bg = b.attrs?.url || frag(b.innerHtml).querySelector("img")?.getAttribute("src") || "";
          if (bg) {
            collectUploads(bg, mediaUrls);
            const s = mkSection("image", {
              image: bg,
              altText: b.attrs?.alt || "",
              alignment: "center",
            });
            s.label = "Imagen";
            s.layout = "full-width";
            sections.push(s);
          }
          if (b.innerBlocks.length) walk(b.innerBlocks);
          break;
        }
        case "table": {
          if (isEmptyHtml(b.innerHtml)) break;
          collectUploads(b.innerHtml, mediaUrls);
          const s = mkSection("html_block", { htmlContent: b.innerHtml.trim(), htmlBlockAlignment: "center" });
          s.label = "Tabla";
          sections.push(s);
          break;
        }
        case "html": {
          if (isEmptyHtml(b.innerHtml)) break;
          collectUploads(b.innerHtml, mediaUrls);
          const s = mkSection("html_block", { htmlContent: b.innerHtml.trim(), htmlBlockAlignment: "none" });
          s.label = "HTML";
          sections.push(s);
          break;
        }
        case "shortcode": {
          const code = (frag(b.innerHtml).textContent || b.innerHtml || "").trim();
          if (/trustindex/i.test(code)) {
            warnings.push("dropped [trustindex] Google-reviews shortcode (re-add natively)");
          } else if (/ninja[_-]?tables?/i.test(code)) {
            warnings.push(`dropped Ninja-Table shortcode ${code} (rebuild table manually)`);
          } else if (code) {
            warnings.push(`dropped shortcode: ${code}`);
          }
          break;
        }
        default: {
          if (b.innerBlocks.length > 0) {
            warnings.push(`unknown container block "${name}" flattened`);
            walk(b.innerBlocks);
          } else if (!isEmptyHtml(b.innerHtml)) {
            warnings.push(`unknown block "${name}" kept as HTML`);
            collectUploads(b.innerHtml, mediaUrls);
            const s = mkSection("html_block", { htmlContent: b.innerHtml.trim(), htmlBlockAlignment: "none" });
            s.label = name;
            sections.push(s);
          }
        }
      }
    }
  };

  walk(blocks);
  flushText();

  // Renumber sort_order in document order.
  sections.forEach((s, i) => (s.sort_order = i));
  return { sections, mediaUrls: [...mediaUrls], warnings };
}

// ── helpers ──────────────────────────────────────────────────────────────────

function decodeAttrText(v) {
  if (!v) return "";
  // Gutenberg escapes markup in attrs like "<strong>X</strong>".
  return frag(String(v)).textContent?.trim() || "";
}

function youtubeEmbedHtml(url) {
  if (!url) return "";
  let id = "";
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) id = yt[1];
  if (id) {
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;"><iframe src="https://www.youtube.com/embed/${id}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  }
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) {
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;"><iframe src="https://player.vimeo.com/video/${vimeo[1]}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  }
  return "";
}

function buttonSection(block, mediaUrls) {
  const body = frag(block.innerHtml);
  const a = body.querySelector("a");
  const label = (a?.textContent || decodeAttrText(block.attrs?.text) || "").trim();
  const href = a?.getAttribute("href") || block.attrs?.url || "";
  if (!label && !href) return null;
  collectUploads(href, mediaUrls);
  const isWa = /wa\.me|whatsapp/i.test(href);
  const s = {
    id: randomUUID(),
    label: "Botón",
    show: true,
    sort_order: 0,
    layout: "card",
    type: "button",
    content: {
      buttonLabel: label || "Más info",
      buttonType: isWa ? "whatsapp" : "url",
      buttonTarget: href,
      buttonStyle: "solid",
      buttonAlignment: "center",
    },
  };
  return s;
}

const JETPACK_FIELD_TYPE = {
  "jetpack/field-name": "text",
  "jetpack/field-text": "text",
  "jetpack/field-email": "email",
  "jetpack/field-telephone": "phone",
  "jetpack/field-textarea": "textarea",
  "jetpack/field-date": "date",
  "jetpack/field-url": "text",
  "jetpack/field-select": "select",
  "jetpack/field-radio": "select",
  "jetpack/field-checkbox": "checkbox",
  "jetpack/field-checkbox-multiple": "select",
  "jetpack/field-option-radio": "select",
};

function contactFormSection(block) {
  const fields = [];
  let submitLabel = "Enviar";
  const walkFields = (list) => {
    for (const b of list) {
      const t = JETPACK_FIELD_TYPE[b.name];
      if (t) {
        const label = decodeAttrText(b.attrs?.label) || defaultFieldLabel(b.name);
        const field = {
          id: randomUUID(),
          label,
          type: t,
          required: !!b.attrs?.required,
        };
        // Radio/checkbox-multiple options come from inner option blocks or attrs.
        const opts = [];
        for (const inner of b.innerBlocks) {
          if (/field-option/.test(inner.name)) {
            const ol = decodeAttrText(inner.attrs?.label);
            if (ol) opts.push(ol);
          }
        }
        if (Array.isArray(b.attrs?.options)) opts.push(...b.attrs.options.map(String));
        if (opts.length) field.options = opts;
        fields.push(field);
      } else if (b.name === "jetpack/button" || b.name === "button") {
        submitLabel = decodeAttrText(b.attrs?.text) || (frag(b.innerHtml).textContent || "").trim() || submitLabel;
      } else if (b.innerBlocks.length) {
        walkFields(b.innerBlocks);
      }
    }
  };
  walkFields(block.innerBlocks);
  if (fields.length === 0) {
    // Minimal fallback so the section is still useful.
    fields.push(
      { id: randomUUID(), label: "Nombre", type: "text", required: true },
      { id: randomUUID(), label: "Correo electrónico", type: "email", required: true },
      { id: randomUUID(), label: "Mensaje", type: "textarea", required: false },
    );
  }
  return {
    id: randomUUID(),
    label: "Formulario",
    show: true,
    sort_order: 0,
    layout: "card",
    type: "form",
    content: {
      formTitle: decodeAttrText(block.attrs?.subject) || "Contacto",
      fields,
      submitLabel,
      successMessage: "¡Gracias! Hemos recibido tu mensaje.",
    },
  };
}

function defaultFieldLabel(name) {
  return {
    "jetpack/field-name": "Nombre",
    "jetpack/field-email": "Correo electrónico",
    "jetpack/field-telephone": "Teléfono",
    "jetpack/field-textarea": "Mensaje",
    "jetpack/field-text": "Texto",
    "jetpack/field-date": "Fecha",
  }[name] || "Campo";
}
