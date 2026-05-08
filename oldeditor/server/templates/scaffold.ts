/**
 * @file server/templates/scaffold.ts
 * @description Static template files for the exported Vite project
 * 
 * Dependencies are dynamically synced from the main package.json to ensure
 * version parity between the editor and exported projects.
 * 
 * Configuration is centralized in server/config/sharedDependencies.ts
 */

import { readFileSync } from "fs";
import { join } from "path";
import {
  EXPORT_DEV_DEPENDENCIES,
  shouldIncludeInExport
} from "../config/sharedDependencies.js";

// Read main package.json at runtime to sync versions
function getMainPackageJson(): {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
} {
  try {
    const packagePath = join(process.cwd(), "package.json");
    const content = readFileSync(packagePath, "utf8");
    return JSON.parse(content);
  } catch {
    // Fallback if file can't be read (shouldn't happen in normal operation)
    console.warn("[scaffold] Could not read main package.json, using fallback versions");
    return { dependencies: {}, devDependencies: {} };
  }
}

function getExportDependencies(): Record<string, string> {
  const mainPkg = getMainPackageJson();
  const deps: Record<string, string> = {};
  
  for (const [name, version] of Object.entries(mainPkg.dependencies || {})) {
    if (shouldIncludeInExport(name)) {
      deps[name] = version;
    }
  }
  
  // Add express for the static server (specific version for exports)
  deps["express"] = "^4.18.2";
  
  return deps;
}

function getExportDevDependencies(): Record<string, string> {
  const mainPkg = getMainPackageJson();
  const deps: Record<string, string> = {};
  
  for (const name of EXPORT_DEV_DEPENDENCIES) {
    if (mainPkg.devDependencies?.[name]) {
      deps[name] = mainPkg.devDependencies[name];
    }
  }
  
  // Always include @types/express for the server
  deps["@types/express"] = "^4.17.21";
  
  return deps;
}

// Generate package.json dynamically with synced versions
export function generatePackageJson(): string {
  return JSON.stringify({
    name: "exported-website",
    private: true,
    version: "0.0.0",
    type: "module",
    scripts: {
      dev: "vite",
      build: "tsc -b && vite build",
      preview: "vite preview",
      start: "node server.js"
    },
    dependencies: getExportDependencies(),
    devDependencies: getExportDevDependencies(),
  }, null, 2);
}

// Backward compatibility - generate on first access
export const PACKAGE_JSON = generatePackageJson();

// Railpack config for Railway deploys of exported sites.
// Forces `npm prune --omit=dev` after build so the runtime image ships prod deps only,
// which shrinks the image-push step (the main bottleneck in exported-site deploys).
export const RAILPACK_JSON = JSON.stringify(
  {
    $schema: "https://schema.railpack.com",
    provider: "node",
    steps: {
      build: {
        commands: ["npm run build", "npm prune --omit=dev"],
      },
    },
  },
  null,
  2
);

// Vite config for exported project
export const VITE_CONFIG = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});`;

// TypeScript config
export const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": false,
    "noUnusedParameters": false,
    "noFallthroughCasesInSwitch": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}`;

export const TSCONFIG_NODE = `{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}`;

// PostCSS config
export const POSTCSS_CONFIG = `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};`;

// Tailwind config
export const TAILWIND_CONFIG = `import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
      fontFamily: {
        sans: ["Open Sans", "system-ui", "sans-serif"],
        heading: ["var(--font-heading, 'Unbounded')", "system-ui", "sans-serif"],
      },
      boxShadow: {
        elegant: "var(--shadow-elegant)",
        card: "var(--shadow-card)",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;`;

// Express server for Railway with form handling
export const SERVER_JS = `import express from "express";
import path from "path";
import { fileURLToPath } from "url";

console.log("[server] Bootstrapping...");
console.log("[server] Node version:", process.version);
console.log("[server] Environment:", process.env.NODE_ENV || "development");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
console.log("[server] __dirname:", __dirname);

const app = express();
const PORT = process.env.PORT || 3000;
console.log("[server] Target port:", PORT);

// Parse JSON bodies for form submissions
console.log("[server] Configuring JSON parser...");
app.use(express.json({ limit: "10mb" }));

// Form submission handler
app.post("/api/submit-form", async (req, res) => {
  try {
    const { notificationEmail, emailSubject, formTitle, formData, fields, pageTitle } = req.body;
    
    console.log("Form submission received:", { formTitle, notificationEmail });
    
    // If no notification email, just log and return success
    if (!notificationEmail) {
      console.log("Form data (no email configured):", formData);
      return res.json({ success: true });
    }
    
    // Send email via Resend (requires RESEND_API_KEY env var)
    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "noreply@socialdancecentral.com";
    
    if (!RESEND_API_KEY) {
      console.warn("RESEND_API_KEY not configured - form data logged only");
      console.log("Form data:", formData);
      return res.json({ success: true, warning: "Email not sent - API key not configured" });
    }
    
    // Format email body from form fields
    const emailBody = (fields || [])
      .map(f => {
        const value = formData?.[f.id];
        const displayValue = Array.isArray(value) ? value.join(", ") : (value || "N/A");
        return "<p><strong>" + f.label + ":</strong> " + displayValue + "</p>";
      })
      .join("");
    
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + RESEND_API_KEY,
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: notificationEmail,
        subject: emailSubject || ("New submission: " + (formTitle || pageTitle || "Contact Form")),
        html: "<h2>" + (formTitle || "Form Submission") + "</h2>" +
          "<p>A new form submission was received:</p>" +
          emailBody +
          "<hr />" +
          "<p style=\\"color: #666; font-size: 12px;\\">Submitted at: " + new Date().toISOString() + "</p>",
      }),
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error("Resend API error:", errorText);
      return res.status(500).json({ error: "Failed to send email notification" });
    }
    
    console.log("Email sent successfully to:", notificationEmail);
    res.json({ success: true });
  } catch (error) {
    console.error("Form submission error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Serve static files from dist
console.log("[server] Configuring static file serving...");
const distPath = path.join(__dirname, "dist");
console.log("[server] Static files path:", distPath);
app.use(express.static(distPath));

// SPA fallback - redirect all unknown routes to homepage
app.get("*", (req, res) => {
  const indexPath = path.join(distPath, "index.html");
  res.sendFile(indexPath, (err) => {
    if (err) {
      // If index.html can't be served, redirect to root
      res.redirect("/");
    }
  });
});

console.log("[server] Starting HTTP listener...");
app.listen(PORT, function() {
  console.log("[server] Server running on port " + PORT);
  console.log("[server] Form submissions will be sent to configured notification emails");
  if (!process.env.RESEND_API_KEY) {
    console.warn("[server] RESEND_API_KEY not set - email notifications disabled");
  }
  console.log("[server] Ready to accept connections");
});`;

// Main entry point
export const MAIN_TSX = `import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`;

// ============================================
// SEO HELPER FUNCTIONS
// ============================================

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


/**
 * Ensure favicon path is absolute (starts with /) for consistent loading across all routes
 */
function normalizeFaviconPath(faviconPath: string): string {
  if (!faviconPath) return "/favicon.ico";
  
  // If it's already an absolute URL (http/https), use it as-is
  if (faviconPath.startsWith("http://") || faviconPath.startsWith("https://")) {
    return faviconPath;
  }
  
  // If it's a data URL, use it as-is
  if (faviconPath.startsWith("data:")) {
    return faviconPath;
  }
  
  // Ensure path starts with / for proper resolution on subpages
  if (!faviconPath.startsWith("/")) {
    return "/" + faviconPath;
  }
  
  return faviconPath;
}

// ============================================
// SITEMAP & ROBOTS.TXT GENERATORS
// ============================================

/**
 * Generate sitemap.xml with all pages
 */
export function generateSitemapXml(
  pageData: Record<string, unknown>,
  blogData: Array<Record<string, unknown>>
): string | null {
  const canonicalUrl = pageData.canonical_url as string | undefined;
  
  // Without a valid canonical URL, skip sitemap
  if (!canonicalUrl || !canonicalUrl.startsWith("http")) {
    console.warn("[scaffold] No canonical_url set - generating sitemap without absolute URLs");
  }
  
  const domain = (canonicalUrl || "").replace(/\/+$/, "");
  const urls: Array<{ loc: string; priority: string }> = [];
  
  // Homepage (highest priority)
  urls.push({ loc: domain || "/", priority: "1.0" });
  
  // Child pages (sections with navigation_mode === "page")
  const childPages = (pageData.child_pages || []) as Array<{ slug: string }>;
  for (const child of childPages) {
    if (child.slug) {
      const loc = domain ? `${domain}/${child.slug}` : `/${child.slug}`;
      urls.push({ loc, priority: "0.8" });
    }
  }
  
  // Blog index + posts
  const publishedPosts = blogData.filter(p => p.published !== false && p.slug);
  if (publishedPosts.length > 0) {
    const blogLoc = domain ? `${domain}/blog` : "/blog";
    urls.push({ loc: blogLoc, priority: "0.7" });
    
    for (const post of publishedPosts) {
      const postLoc = domain ? `${domain}/blog/${post.slug}` : `/blog/${post.slug}`;
      urls.push({ loc: postLoc, priority: "0.6" });
    }
  }
  
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <priority>${u.priority}</priority>
  </url>`).join("\n")}
</urlset>
`;
}

/**
 * Generate robots.txt with sitemap reference
 */
export function generateRobotsTxt(pageData: Record<string, unknown>): string {
  const canonicalUrl = pageData.canonical_url as string | undefined;
  
  if (canonicalUrl && canonicalUrl.startsWith("http")) {
    const domain = canonicalUrl.replace(/\/+$/, "");
    return `User-agent: *
Allow: /

Sitemap: ${domain}/sitemap.xml
`;
  }
  
  // Fallback without sitemap reference (relative sitemap won't work)
  return `User-agent: *
Allow: /
`;
}

// ============================================
// JSON-LD STRUCTURED DATA
// ============================================

/**
 * Generate JSON-LD schemas for SEO
 */
function generateJsonLdSchemas(pageData: Record<string, unknown>): string {
  const schemas: Array<Record<string, unknown>> = [];
  
  // WebSite schema (always)
  schemas.push({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: pageData.seo_title || pageData.title || "Website",
    description: pageData.seo_description || pageData.tagline || "",
  });
  
  // Organization schema (if business_name exists)
  if (pageData.business_name) {
    const orgSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: pageData.business_name,
    };
    if (pageData.business_description || pageData.seo_description) {
      orgSchema.description = pageData.business_description || pageData.seo_description;
    }
    if (pageData.business_email) orgSchema.email = pageData.business_email;
    if (pageData.business_phone) orgSchema.telephone = pageData.business_phone;
    if (pageData.business_address) {
      orgSchema.address = {
        "@type": "PostalAddress",
        streetAddress: pageData.business_address,
      };
    }
    schemas.push(orgSchema);
  }
  
  // LocalBusiness/DanceSchool from location sections
  const sections = (pageData.sections || []) as Array<Record<string, unknown>>;
  for (const section of sections) {
    if (section.show !== false && section.type === "location") {
      const content = (section.content || {}) as Record<string, unknown>;
      if (content.address || content.venueName) {
        const danceSchoolSchema: Record<string, unknown> = {
          "@context": "https://schema.org",
          "@type": "DanceSchool",
          name: content.venueName || pageData.business_name || pageData.title,
        };
        if (content.address) {
          danceSchoolSchema.address = {
            "@type": "PostalAddress",
            streetAddress: content.address,
            ...(content.city ? { addressLocality: content.city } : {}),
            ...(content.country ? { addressCountry: content.country } : {}),
          };
        }
        schemas.push(danceSchoolSchema);
        break; // Only include first location
      }
    }
  }
  
  // NOTE: FAQPage JSON-LD is NOT injected here to avoid duplicates.
  // It is rendered by the FAQPageJsonLd React component in Index.tsx and SectionPage.tsx,
  // which aggregates ALL info sections into a single FAQPage schema.
  
  // DanceEvent (if page has start_date)
  if (pageData.start_date) {
    const eventSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "DanceEvent",
      name: pageData.title,
      startDate: pageData.start_date,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    };
    if (pageData.end_date) eventSchema.endDate = pageData.end_date;
    if (pageData.seo_description || pageData.tagline) {
      eventSchema.description = pageData.seo_description || pageData.tagline;
    }
    if (pageData.location_text) {
      eventSchema.location = {
        "@type": "Place",
        name: pageData.location_text,
      };
    }
    schemas.push(eventSchema);
  }
  
  /* v8 ignore next -- unreachable: WebSite schema is always pushed above, so schemas is never empty */
  if (schemas.length === 0) return "";

  return `<script type="application/ld+json">${JSON.stringify(schemas)}</script>`;
}

// ============================================
// CRAWLER FALLBACK (NOSCRIPT)
// ============================================

/**
 * Generate noscript content for crawlers that don't execute JS
 */
function generateCrawlerFallback(pageData: Record<string, unknown>): string {
  const childPages = (pageData.child_pages || []) as Array<{ slug: string; label: string }>;
  const title = escapeHtml(String(pageData.title || ""));
  const tagline = pageData.tagline ? escapeHtml(String(pageData.tagline)) : "";
  const businessName = pageData.business_name ? escapeHtml(String(pageData.business_name)) : "";
  
  const navLinks = childPages
    .slice(0, 10) // Limit to 10 links
    .map(p => `<a href="/${escapeHtml(p.slug)}">${escapeHtml(p.label || p.slug)}</a>`)
    .join(" | ");
  
  return `
    <noscript>
      <main role="main" aria-label="Page content">
        <header>
          <h1>${title}</h1>
          ${tagline ? `<p>${tagline}</p>` : ""}
        </header>
        <nav aria-label="Site navigation">
          <a href="/">Home</a>${navLinks ? ` | ${navLinks}` : ""}
        </nav>
        ${businessName ? `<footer><p>&copy; ${new Date().getFullYear()} ${businessName}</p></footer>` : ""}
      </main>
    </noscript>`;
}

// ============================================
// INDEX.HTML GENERATOR
// ============================================

export function generateIndexHtml(
  pageData: Record<string, unknown>,
  siteConfig: { canonicalUrl?: string; favicon?: string; ogImage?: string }
): string {
  const title = String(pageData.title || "Website");
  const description = String(pageData.seo_description || pageData.tagline || "");
  const ogTitle = String(pageData.og_title || title);
  const ogDescription = String(pageData.og_description || description);
  const ogImage = siteConfig.ogImage || String(pageData.og_image || "");
  const rawFavicon = siteConfig.favicon || String(pageData.favicon || "/favicon.ico");
  const favicon = normalizeFaviconPath(rawFavicon);
  const lang = String(pageData.default_language || "en");
  const bgColor = String(pageData.color_background || "25 33% 95%"); // SDC default: Clarity #F5F1EE

  // Generate JSON-LD schemas
  const jsonLdSchemas = generateJsonLdSchemas(pageData);
  
  // Generate noscript fallback for crawlers
  const noscriptContent = generateCrawlerFallback(pageData);
  
  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" type="image/png" href="${escapeHtml(favicon)}" />
    <meta name="theme-color" content="hsl(${escapeHtml(bgColor)})" />

    <!-- TicketTailor CDN preconnect (no-op for pages without a TicketTailor section; harmless otherwise) -->
    <link rel="preconnect" href="https://cdn.tickettailor.com" crossorigin />
    <link rel="dns-prefetch" href="https://cdn.tickettailor.com" />
    <link rel="preload" href="https://cdn.tickettailor.com/js/widgets/min/widget.js" as="script" crossorigin />

    <!-- Canonical and OG URLs - dynamically resolved -->
    <link rel="canonical" href="" data-dynamic-url="true" />
    <meta property="og:url" content="" data-dynamic-url="true" />
    
    <!-- Open Graph -->
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(ogTitle)}" />
    <meta property="og:description" content="${escapeHtml(ogDescription)}" />
    ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" data-local-path="${escapeHtml(ogImage)}" />` : ""}
    
    <!-- Twitter Card -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escapeHtml(ogDescription)}" />
    ${ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" data-local-path="${escapeHtml(ogImage)}" />` : ""}
    
    <!-- JSON-LD Structured Data -->
    ${jsonLdSchemas}
    
    <!-- Dynamic URL Resolution Script -->
    <script>
      (function() {
        var base = '${siteConfig.canonicalUrl?.replace(/\/+$/, '').replace(/'/g, "\\'") || ''}';
        try {
          if (!base && typeof import !== 'undefined' && import.meta && import.meta.env && import.meta.env.VITE_SITE_BASE_URL) {
            base = import.meta.env.VITE_SITE_BASE_URL.replace(/\\/+$/, '');
          }
        } catch(e) {}
        if (!base && typeof window !== 'undefined' && window.location && window.location.origin) {
          base = window.location.origin;
        }
        var path = (typeof window !== 'undefined' && window.location) ? window.location.pathname : '/';
        if (base) {
          document.querySelectorAll('[data-dynamic-url="true"]').forEach(function(el) {
            if (el.tagName === 'LINK') el.href = base + path;
            else el.content = base + path;
          });
          document.querySelectorAll('[data-local-path]').forEach(function(el) {
            var localPath = el.getAttribute('data-local-path');
            if (localPath && !localPath.startsWith('http')) {
              el.content = base + (localPath.startsWith('/') ? localPath : '/' + localPath);
            }
          });
        }
      })();
    </script>
  </head>
  <body>
    <div id="root">${noscriptContent}</div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
}

// Generate App.tsx that uses pageData with ErrorBoundary
// ALWAYS include SectionPage route - child_pages may exist even if not detected at generation time
export function generateAppTsx(pageData: Record<string, unknown>, hasBlog: boolean): string {
  return `import React from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Index from "@/pages/Index";
import SectionPage from "@/pages/SectionPage";
import NotFound from "@/pages/NotFound";
${hasBlog ? 'import Blog from "@/pages/Blog";\nimport BlogPost from "@/pages/BlogPost";' : ""}

// Error boundary to catch and display runtime errors
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ErrorBoundary] Caught error:", error);
    console.error("[ErrorBoundary] Component stack:", errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ 
          minHeight: "100vh", 
          display: "flex", 
          alignItems: "center", 
          justifyContent: "center",
          backgroundColor: "#1a1a1a",
          color: "#fff",
          padding: "20px"
        }}>
          <div style={{ maxWidth: "800px", textAlign: "center" }}>
            <h1 style={{ fontSize: "24px", marginBottom: "16px" }}>Something went wrong</h1>
            <pre style={{ 
              textAlign: "left", 
              backgroundColor: "#333", 
              padding: "16px", 
              borderRadius: "8px",
              overflow: "auto",
              fontSize: "12px",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word"
            }}>
              {this.state.error?.message}
              {"\\n\\n"}
              {this.state.error?.stack}
            </pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/:slug" element={<SectionPage />} />
${hasBlog ? '          <Route path="/blog" element={<Blog />} />\\n          <Route path="/blog/:slug" element={<BlogPost />} />' : ""}
          <Route path="*" element={<NotFound />} />
        </Routes>
        <Toaster />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;`;
}

// Generate Index page that uses pageData
// FAQPage JSON-LD is rendered here ONLY (not in index.html) to avoid duplicates
export const INDEX_PAGE = `import { pageData } from "@/data/pageData";
import { PublicLanding } from "@/components/PublicLanding";
import { FAQPageJsonLd } from "@/components/public/seo/StructuredData";

export default function Index() {
  return (
    <>
      {/* Single source of FAQPage JSON-LD - aggregates ALL info sections */}
      <FAQPageJsonLd sections={pageData.sections || []} scriptId="faq-jsonld" />
      <PublicLanding page={pageData} />
    </>
  );
}`;

// Generate SectionPage - redirects to / for unknown slugs
// Includes FAQPage JSON-LD for info sections and BreadcrumbList for navigation hierarchy
export const SECTION_PAGE = `import { useParams, Navigate } from "react-router-dom";
import { pageData } from "@/data/pageData";
import { SectionPageContent } from "@/components/SectionPageContent";
import { FAQPageJsonLd, BreadcrumbJsonLd } from "@/components/public/seo/StructuredData";
import { getSiteBaseUrl } from "@/lib/site-config";

export default function SectionPage() {
  const { slug } = useParams<{ slug: string }>();
  
  // Safety check for child_pages
  if (!pageData.child_pages || !Array.isArray(pageData.child_pages)) {
    console.error("[SectionPage] child_pages is missing or invalid");
    return <Navigate to="/" replace />;
  }
  
  // Find the child page by slug
  const childPage = pageData.child_pages.find((p: any) => p.slug === slug);
  
  // Redirect to homepage if page not found
  if (!childPage) {
    return <Navigate to="/" replace />;
  }
  
  // Use childPage.section (singular) - wrap in array for components that need it
  const sections = childPage.section ? [childPage.section] : [];
  
  // Build breadcrumb for navigation hierarchy - ensure name is always a string
  const baseUrl = getSiteBaseUrl();
  const safeSlug = slug ?? "";
  const pageName: string = String(childPage.title || childPage.label || childPage.slug || "Page");
  const breadcrumbItems = [
    { name: String(pageData.title || "Home"), url: baseUrl || "/" },
    { name: pageName, url: baseUrl ? baseUrl + "/" + safeSlug : "/" + safeSlug },
  ];
  
  return (
    <>
      {/* Inject FAQPage JSON-LD if info sections exist */}
      <FAQPageJsonLd sections={sections} scriptId="section-faq-jsonld" />
      {/* Inject BreadcrumbList JSON-LD for navigation hierarchy */}
      <BreadcrumbJsonLd items={breadcrumbItems} scriptId="section-breadcrumb-jsonld" />
      <SectionPageContent page={pageData} childPage={childPage} />
    </>
  );
}`;

// Generate Blog page - uses static data with @/components/public/ paths
export const BLOG_PAGE = `import { pageData } from "@/data/pageData";
import { blogPosts } from "@/data/blogData";
import { BlogIndexContent } from "@/components/public/blog/BlogIndexContent";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import { useStyleSettings } from "@/hooks/public/useStyleSettings";
import { useDocumentHead } from "@/hooks/public/useDocumentHead";

export default function Blog() {
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);

  const canonicalBase = (pageData as any).canonical_url?.replace(/\\/+$/, '');
  useDocumentHead({
    canonicalUrl: canonicalBase ? canonicalBase + '/blog' : undefined,
    fontHeading: styles.fontHeading,
    fontBody: styles.fontBody,
  });

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long", day: "numeric", year: "numeric"
    });
  };
  
  return (
    <div style={{ backgroundColor: colors.background, minHeight: "100vh" }}>
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
      />
      <main className="pt-16">
        <BlogIndexContent 
          posts={blogPosts.filter(p => p.published)}
          effectiveColors={{
            text: colors.text,
            primary: colors.primary,
            cardBackground: colors.cardBg,
            secondaryText: colors.secondaryText,
            buttonText: colors.buttonText,
            border: colors.border,
          }}
          formatDate={formatDate}
        />
      </main>
      <FooterSection
        page={pageData}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styles.fontHeading}
      />
    </div>
  );
}`;

// Generate BlogPost page - uses static data with @/components/public/ paths
// Includes JSON-LD BlogPosting schema for SEO
export const BLOG_POST_PAGE = `import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { pageData } from "@/data/pageData";
import { blogPosts } from "@/data/blogData";
import { BlogPostContent } from "@/components/public/blog/BlogPostContent";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { useCTAHandlers } from "@/components/public/landing/useCTAHandlers";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import { useStyleSettings } from "@/hooks/public/useStyleSettings";
import { useDocumentHead } from "@/hooks/public/useDocumentHead";
import { getSiteBaseUrl } from "@/lib/site-config";
import { toCSS } from "@/lib/public/colorUtils";

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);
  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({ page: pageData as any, isPreview: false });

  const post = blogPosts.find(p => p.slug === slug);

  const canonicalBase = (pageData as any).canonical_url?.replace(/\\/+$/, '');
  useDocumentHead({
    title: post ? (post.seo_title || post.title) + ' | ' + ((pageData as any).title || '') : undefined,
    description: post?.seo_description || post?.excerpt,
    canonicalUrl: (canonicalBase && post) ? canonicalBase + '/blog/' + post.slug : undefined,
    fontHeading: styles.fontHeading,
    fontBody: styles.fontBody,
  });
  
  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long", day: "numeric", year: "numeric"
    });
  };
  
  // Inject BlogPosting JSON-LD for SEO
  useEffect(() => {
    if (!post) return;
    
    const baseUrl = getSiteBaseUrl();
    const blogPostingSchema = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.seo_title || post.title,
      description: post.seo_description || post.excerpt || "",
      author: post.author ? {
        "@type": "Person",
        name: post.author
      } : undefined,
      datePublished: post.published_at || post.created_at,
      dateModified: post.updated_at,
      image: post.featured_image ? (
        post.featured_image.startsWith("http") 
          ? post.featured_image 
          : baseUrl + (post.featured_image.startsWith("/") ? post.featured_image : "/" + post.featured_image)
      ) : undefined,
      url: baseUrl + "/blog/" + post.slug,
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": baseUrl + "/blog/" + post.slug
      },
      ...(post.tags && post.tags.length > 0 ? { keywords: post.tags.join(", ") } : {})
    };
    
    // Remove undefined values
    const cleanSchema = JSON.parse(JSON.stringify(blogPostingSchema));
    
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "blog-post-jsonld";
    script.textContent = JSON.stringify(cleanSchema);
    
    // Remove any existing script
    const existing = document.getElementById("blog-post-jsonld");
    if (existing) existing.remove();
    
    document.head.appendChild(script);
    
    return () => {
      const el = document.getElementById("blog-post-jsonld");
      if (el) el.remove();
    };
  }, [post]);
  
  if (!post) {
    return (
      <div style={{ backgroundColor: colors.background, minHeight: "100vh" }}>
        <NavigationHeader
          logo={colors.logo}
          logoAlt={(pageData as any).logo_alt}
          sections={pageData.sections || []}
          backgroundColor={colors.background}
          textColor={colors.text}
          primaryColor={colors.primary}
        />
        <div className="min-h-screen flex items-center justify-center pt-16">
          <h1 className="text-2xl" style={{ color: colors.text }}>Post not found</h1>
        </div>
        <FooterSection
          page={pageData}
          effectiveColorFooterBg={colors.footerBg}
          effectiveColorBorder={colors.border}
          effectiveColorSecondaryText={colors.secondaryText}
          effectiveColorLink={colors.link}
          effectiveColorPrimary={colors.primary}
          effectiveColorText={colors.text}
          fontHeading={styles.fontHeading}
        />
      </div>
    );
  }
  
  return (
    <div style={{ backgroundColor: colors.background, minHeight: "100vh" }}>
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
      />
      <main className="pt-16">
        <BlogPostContent
          post={post}
          effectiveColors={{
            background: colors.background,
            text: colors.text,
            primary: colors.primary,
            secondaryText: colors.secondaryText,
          }}
          formatDate={formatDate}
        />
      </main>
      {(pageData as any).show_bottom_cta !== false && (pageData as any).bottom_cta_all_pages && ((pageData as any).bottom_cta_label || (pageData as any).main_cta_label) && (
        <BottomCTA
          ctaLabel={(pageData as any).bottom_cta_label || (pageData as any).main_cta_label || ""}
          onCTAClick={handleBottomCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styles.ctaAnimationType}
          buttonStyle={styles.buttonStyle}
          gradientEnd={toCSS(colors.gradientEnd)}
          heading={(pageData as any).bottom_cta_heading || "Ready to Join?"}
          description={(pageData as any).bottom_cta_description || "Don't miss out on this amazing experience. Secure your spot now!"}
          bgType={(pageData as any).bottom_cta_bg_type || "default"}
          bgColor={(pageData as any).bottom_cta_bg_color || "#1F2937"}
          bgGradientStart={(pageData as any).bottom_cta_bg_gradient_start || "#3B82F6"}
          bgGradientEnd={(pageData as any).bottom_cta_bg_gradient_end || "#8B5CF6"}
          bgImage={(pageData as any).bottom_cta_bg_image}
        />
      )}
      {(pageData as any).show_floating_cta && (pageData as any).floating_cta_all_pages && ((pageData as any).floating_cta_label || (pageData as any).main_cta_label) && (
        <FloatingCTA
          ctaLabel={(pageData as any).floating_cta_label || (pageData as any).main_cta_label || ""}
          onCTAClick={handleFloatingCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styles.ctaAnimationType}
          buttonStyle={styles.buttonStyle}
          gradientEnd={toCSS(colors.gradientEnd)}
        />
      )}
      <FooterSection
        page={pageData}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styles.fontHeading}
      />
    </div>
  );
}`;

// Branded 404 NotFound page - uses site's colors, header, and footer
export const NOT_FOUND_PAGE = `import { Link } from "react-router-dom";
import { pageData } from "@/data/pageData";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import { useStyleSettings } from "@/hooks/public/useStyleSettings";

export default function NotFound() {
  const colors = useEffectiveColors(pageData);
  const styles = useStyleSettings(pageData);
  
  return (
    <div 
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: colors.background }}
    >
      <NavigationHeader
        logo={colors.logo}
        logoAlt={(pageData as any).logo_alt}
        sections={pageData.sections || []}
        backgroundColor={colors.background}
        textColor={colors.text}
        primaryColor={colors.primary}
      />

      <main className="flex-1 flex flex-col items-center justify-center px-4">
        <div className="text-center">
          {pageData.logo && (
            <img
              src={pageData.logo as string}
              alt={(pageData as any).logo_alt || "Logo"}
              className="h-16 w-auto mx-auto mb-8"
            />
          )}
          <h1 
            className="text-8xl md:text-9xl font-bold mb-4"
            style={{ color: colors.primary }}
          >
            404
          </h1>
          <p 
            className="text-xl md:text-2xl mb-8"
            style={{ color: colors.text }}
          >
            Page not found
          </p>
          <Link 
            to="/"
            className="inline-block px-6 py-3 rounded-lg font-medium transition-opacity hover:opacity-90"
            style={{ 
              backgroundColor: colors.primary, 
              color: colors.buttonText 
            }}
          >
            Go back home
          </Link>
        </div>
      </main>
      
      <FooterSection
        page={pageData}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styles.fontHeading}
      />
    </div>
  );
}`;

// Site config module
export const SITE_CONFIG = `/**
 * Site Configuration
 * Set VITE_SITE_BASE_URL environment variable to override the default behavior.
 */

export const getSiteBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_SITE_BASE_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\\/+$/, '');
  }
  
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  
  return '';
};

export const getAbsoluteUrl = (relativePath: string = '/'): string => {
  const base = getSiteBaseUrl();
  if (!base) return relativePath;
  const path = relativePath.startsWith('/') ? relativePath : '/' + relativePath;
  return base + path;
};

export const hasConfiguredBaseUrl = (): boolean => {
  const envUrl = import.meta.env.VITE_SITE_BASE_URL;
  return !!(envUrl && typeof envUrl === 'string' && envUrl.trim() !== '');
};`;
