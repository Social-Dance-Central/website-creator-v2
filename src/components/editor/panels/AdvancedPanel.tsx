/**
 * @file AdvancedPanel.tsx
 * @description Advanced tab panel (admin-only): full-page v1 import, GitHub,
 * Cookie consent, Media, Export placeholder.
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase/client";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { GitBranch, Cookie, ImageIcon, Upload, Download, Loader2, Check, X, Palette, UserCog, BarChart3, Megaphone, LineChart } from "lucide-react";
import { MediaMigrationSection } from "./MediaMigrationSection";
import { getPageOwnerEmail, transferPageOwnership, saveBlogPost } from "@/lib/supabase/queries";
import {
  exportFullPageToJson,
  convertFullPage,
  type FullPageImportResult,
} from "@/lib/full-page-transfer";
import { hslToHex } from "@/lib/colors";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

/**
 * Wraps every uncolored text node of an HTML fragment in a
 * `<span style="color:…">`, leaving any text already inside a colored element
 * untouched. Ported from v1 `AdvancedSettingsEditor.tsx`.
 */
function applyThemeColorToHtml(html: string, themeColor: string): string {
  if (!html || !themeColor) return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodesToWrap: Text[] = [];
  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text;
    if (!textNode.textContent.trim()) continue;
    let parent = textNode.parentElement;
    let hasColor = false;
    while (parent && parent !== doc.body) {
      if (parent.style.color) {
        hasColor = true;
        break;
      }
      parent = parent.parentElement;
    }
    if (!hasColor) nodesToWrap.push(textNode);
  }
  for (const textNode of nodesToWrap) {
    const span = doc.createElement("span");
    span.style.color = themeColor;
    textNode.parentNode?.insertBefore(span, textNode);
    span.appendChild(textNode);
  }
  return doc.body.innerHTML;
}

/**
 * Recolors a single HTML string field across every record of `content[key]`
 * when it is an array of objects; otherwise leaves `content` untouched.
 */
function recolorArrayField(
  content: Record<string, unknown>,
  key: string,
  field: string,
  themeColor: string,
): void {
  const value = content[key];
  if (!Array.isArray(value)) return;
  content[key] = (value as Record<string, unknown>[]).map((entry) => {
    const fieldValue = entry[field];
    if (typeof fieldValue !== "string") return entry;
    return { ...entry, [field]: applyThemeColorToHtml(fieldValue, themeColor) };
  });
}

/**
 * Applies the theme color to all uncolored rich-text across the supported
 * content fields of every section. Ported from v1.
 */
function applyThemeColorToSections(sections: Section[], themeColor: string): Section[] {
  return sections.map((section) => {
    const content = { ...section.content } as Record<string, unknown>;
    if (typeof content.text === "string") {
      content.text = applyThemeColorToHtml(content.text, themeColor);
    }
    recolorArrayField(content, "items", "content", themeColor);
    recolorArrayField(content, "testimonials", "content", themeColor);
    recolorArrayField(content, "highlights", "text", themeColor);
    recolorArrayField(content, "tiers", "description", themeColor);
    return { ...section, content } as Section;
  });
}

interface AdvancedPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  storeApi: EditorStoreApi;
}

export function AdvancedPanel({ page, updatePage, storeApi }: AdvancedPanelProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ fileName: string; result: FullPageImportResult } | null>(
    null,
  );

  // Debounced GitHub repo-existence check (green ✓ / red ✗), mirroring v1.
  const repoName = page.github_repo_name ?? "";
  const [repoStatus, setRepoStatus] = useState<"idle" | "checking" | "exists" | "missing">("idle");

  useEffect(() => {
    const name = repoName.trim();
    if (!name) {
      setRepoStatus("idle");
      return;
    }
    setRepoStatus("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await getSupabaseClient().auth.getSession();
          const token = data.session?.access_token;
          const res = await fetch("/api/v1/check-repo", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ repoName: name }),
          });
          if (cancelled) return;
          if (!res.ok) {
            setRepoStatus("idle");
            return;
          }
          const body = (await res.json()) as { exists?: boolean };
          setRepoStatus(body.exists ? "exists" : "missing");
        } catch {
          if (!cancelled) setRepoStatus("idle");
        }
      })();
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [repoName]);

  // Ownership transfer (admin-only panel). Resolve the current owner's email via
  // the admin RPC (the browser cannot read auth.users itself), then allow handing
  // the page to another registered user.
  const pageId = page.id;
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  const [ownerLoading, setOwnerLoading] = useState(true);
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOwnerLoading(true);
    void getPageOwnerEmail(pageId)
      .then((email) => {
        if (!cancelled) setOwnerEmail(email);
      })
      .finally(() => {
        if (!cancelled) setOwnerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  const handleTransferOwnership = (): void => {
    const email = newOwnerEmail.trim();
    if (!email || transferring) return;
    setTransferring(true);
    void transferPageOwnership(pageId, email)
      .then((result) => {
        switch (result.status) {
          case "ok":
            toast.success(`Ownership transferred to ${result.email ?? email}.`);
            setOwnerEmail(result.email ?? email);
            if (result.user_id) updatePage({ owner_id: result.user_id });
            setNewOwnerEmail("");
            break;
          case "user_not_found":
            toast.error("No registered user with that email.");
            break;
          case "already_owner":
            toast.info("That user already owns this page.");
            break;
          case "slug_conflict":
            toast.error("That user already has a page with this URL slug. Change the slug first.");
            break;
          default:
            toast.error("Couldn't transfer ownership. Please try again.");
        }
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : "Couldn't transfer ownership.");
      })
      .finally(() => {
        setTransferring(false);
      });
  };

  // Export the whole current page (settings, hero, theme, sections) + blog posts
  // as a v2-native JSON file. Reads the live store so the newest edits are included.
  const handleExportFullPage = (): void => {
    const state = storeApi.getState();
    const current = state.page ?? page;
    const json = exportFullPageToJson(current, state.blogPosts);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `page-${current.slug || current.id}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    // Reset so the same file can be re-selected later.
    if (importInputRef.current) importInputRef.current.value = "";
    if (!file) return;
    void file
      .text()
      .then((text) => {
        const result = convertFullPage(text);
        setPending({ fileName: file.name, result });
      })
      .catch((err: unknown) => {
        toast.error(`Import failed: ${err instanceof Error ? err.message : "Unknown error"}`);
      });
  };

  const applyImport = (): void => {
    if (!pending) return;
    const { result } = pending;
    updatePage(result.updates);
    toast.success(
      `Imported full page — ${String(result.sectionCount)} section${result.sectionCount !== 1 ? "s" : ""}. Review and Save.`,
    );
    if (result.warnings.length > 0) {
      toast.warning(`${String(result.warnings.length)} field(s) skipped: ${result.warnings.join(", ")}`);
    }
    // Blog posts persist independently of the page (they don't ride save_full_page),
    // so bind them to this page id and upsert immediately (same-slug posts overwrite).
    if (result.blogPosts.length > 0) {
      const posts = result.blogPosts.map((p) => ({ ...p, page_id: page.id }));
      storeApi.getState().setBlogPosts(posts);
      void Promise.all(posts.map((p) => saveBlogPost(p)))
        .then((results) => {
          const ok = results.filter(Boolean).length;
          toast.success(`Imported ${String(ok)} blog post${ok !== 1 ? "s" : ""}.`);
        })
        .catch(() => {
          toast.error("Some blog posts failed to import.");
        });
    }
    setPending(null);
  };

  // Color Maintenance: apply the effective theme text color to all uncolored
  // text across the current page's sections. The value lands in an inline
  // `style.color`, so HSL triplets are converted to hex first.
  const effectiveColors = useEffectiveColors(page);
  const themeTextColor = effectiveColors.text.startsWith("#")
    ? effectiveColors.text
    : hslToHex(effectiveColors.text);

  const handleApplyThemeColors = (): void => {
    const sections = applyThemeColorToSections(page.sections ?? [], themeTextColor);
    storeApi.getState().updatePage({ sections });
    toast.success("Theme color applied to all uncolored text");
  };

  return (
    <div className="space-y-2">
      <Accordion multiple defaultValue={["import"]} className="space-y-2">

        {/* Full page import / export */}
        <AccordionItem value="import" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-muted-foreground" />
              Import / Export Full Page
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-4">
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Download this whole page (hero, theme, colors, typography, sections
                and blog posts) as a JSON file — useful for backups or reproducing a
                real page in a local editor.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportFullPage}
                aria-label="Download this page as JSON"
              >
                <Download className="h-4 w-4 mr-2" />
                Download full-page JSON
              </Button>
            </div>
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs text-muted-foreground">
                Import a full-page JSON export. This <strong>overwrites this
                page&apos;s settings and replaces all its sections</strong> — its URL
                slug is kept. Blog posts in the file are added to this page (posts
                with the same slug are overwritten). Review and Save afterwards.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => { importInputRef.current?.click(); }}
                aria-label="Choose a full-page file to import"
              >
                <Upload className="h-4 w-4 mr-2" />
                Choose full-page file…
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportFile}
              />
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Ownership */}
        <AccordionItem value="ownership" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <UserCog className="h-4 w-4 text-muted-foreground" />
              Ownership
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-3">
            <div className="space-y-1">
              <Label className="text-sm">Current owner</Label>
              <p className="text-sm text-muted-foreground">
                {ownerLoading ? (
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading…
                  </span>
                ) : (
                  ownerEmail ?? "Unknown"
                )}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="transfer-owner-email">Transfer to (email)</Label>
              <Input
                id="transfer-owner-email"
                type="email"
                value={newOwnerEmail}
                onChange={(e) => { setNewOwnerEmail(e.target.value); }}
                placeholder="new-owner@example.com"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                The email must belong to a registered user. The current owner loses
                access once the page is transferred.
              </p>
            </div>
            <AlertDialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
              <AlertDialogTrigger render={
                <Button
                  variant="destructive"
                  size="sm"
                  className="w-full"
                  disabled={newOwnerEmail.trim() === "" || transferring}
                >
                  {transferring && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Transfer ownership
                </Button>
              } />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Transfer this page to {newOwnerEmail.trim()}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {ownerEmail ? `${ownerEmail} will lose access to this page. ` : ""}
                    If {newOwnerEmail.trim()} is a registered user, they become the new
                    owner. This takes effect immediately.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleTransferOwnership}>
                    Transfer
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </AccordionContent>
        </AccordionItem>

        {/* GitHub */}
        <AccordionItem value="github" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-muted-foreground" />
              GitHub
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="github-repo">Repository Name</Label>
              <div className="relative">
                <Input
                  id="github-repo"
                  value={page.github_repo_name ?? ""}
                  onChange={(e) => { updatePage({ github_repo_name: e.target.value.trim() }); }}
                  placeholder="my-dance-website"
                  className="pr-8"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2" aria-hidden="true">
                  {repoStatus === "checking" && (
                    <Loader2 className="h-3.5 w-3.5 text-muted-foreground animate-spin" />
                  )}
                  {repoStatus === "exists" && <Check className="h-3.5 w-3.5 text-green-500" />}
                  {repoStatus === "missing" && <X className="h-3.5 w-3.5 text-destructive" />}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {repoStatus === "missing"
                  ? "Repository not found under the connected GitHub account — create it on GitHub first (it isn't created automatically)."
                  : "The GitHub repository where your site will be published"}
              </p>
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Cookie Consent */}
        <AccordionItem value="cookie" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Cookie className="h-4 w-4 text-muted-foreground" />
              Cookie Consent
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">Enable Cookie Banner</Label>
                <p className="text-xs text-muted-foreground">
                  Show a cookie consent notice to visitors. The banner only appears on the
                  published site when analytics is also enabled.
                </p>
              </div>
              <Switch
                checked={page.cookie_consent_enabled !== false}
                onCheckedChange={(checked) => {
                  // Analytics/marketing require the cookie banner: disabling it forces them off.
                  updatePage(
                    checked
                      ? { cookie_consent_enabled: true }
                      : {
                          cookie_consent_enabled: false,
                          posthog_enabled: false,
                          meta_pixel_enabled: false,
                          google_tags_enabled: false,
                        },
                  );
                }}
              />
            </div>

            {page.cookie_consent_enabled !== false && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="privacy_policy_url" className="text-sm">
                    Privacy Policy URL (optional)
                  </Label>
                  <Input
                    id="privacy_policy_url"
                    value={page.privacy_policy_url ?? ""}
                    onChange={(e) => {
                      updatePage({ privacy_policy_url: e.target.value });
                    }}
                    placeholder="https://example.com/privacy"
                  />
                  <p className="text-xs text-muted-foreground">
                    Linked from the banner and the &ldquo;Manage Cookies&rdquo; dialog.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cookie_banner_text" className="text-sm">
                    Banner Text (optional)
                  </Label>
                  <textarea
                    id="cookie_banner_text"
                    value={page.cookie_banner_text ?? ""}
                    onChange={(e) => {
                      updatePage({ cookie_banner_text: e.target.value });
                    }}
                    rows={3}
                    placeholder="Leave blank to use the built-in, language-aware notice."
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                  <p className="text-xs text-muted-foreground">
                    Overrides the default notice for all languages. Leave blank to keep the
                    translated default.
                  </p>
                </div>
              </>
            )}
          </AccordionContent>
        </AccordionItem>

        {/* Analytics (PostHog) */}
        <AccordionItem value="posthog" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
              Analytics (PostHog)
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">Enable PostHog</Label>
                <p className="text-xs text-muted-foreground">
                  {page.cookie_consent_enabled === false
                    ? "Enable the cookie banner first to use analytics."
                    : "Inject PostHog into the published site. Runs cookieless/anonymous until visitors consent."}
                </p>
              </div>
              <Switch
                checked={page.posthog_enabled === true}
                disabled={page.cookie_consent_enabled === false}
                onCheckedChange={(checked) => {
                  updatePage({ posthog_enabled: checked });
                }}
              />
            </div>

            {page.posthog_enabled === true && page.cookie_consent_enabled !== false && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="posthog_api_key" className="text-sm">
                    Project API Key
                  </Label>
                  <Input
                    id="posthog_api_key"
                    value={page.posthog_api_key ?? ""}
                    onChange={(e) => {
                      updatePage({ posthog_api_key: e.target.value });
                    }}
                    placeholder="phc_..."
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="posthog_api_host" className="text-sm">
                    API Host (optional)
                  </Label>
                  <Input
                    id="posthog_api_host"
                    value={page.posthog_api_host ?? ""}
                    onChange={(e) => {
                      updatePage({ posthog_api_host: e.target.value });
                    }}
                    placeholder="https://eu.i.posthog.com"
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label className="text-sm">Require consent before tracking</Label>
                    <p className="text-xs text-muted-foreground">
                      {page.posthog_consent_mode === "consent-first"
                        ? "No analytics load until a visitor accepts (strictest; recommended for the EU)."
                        : "Runs cookieless/anonymous immediately and upgrades to cookies on consent."}
                    </p>
                  </div>
                  <Switch
                    checked={page.posthog_consent_mode === "consent-first"}
                    onCheckedChange={(checked) => {
                      updatePage({
                        posthog_consent_mode: checked ? "consent-first" : "cookieless-default",
                      });
                    }}
                  />
                </div>
              </>
            )}
          </AccordionContent>
        </AccordionItem>

        {/* Marketing (Meta Pixel) */}
        <AccordionItem value="meta-pixel" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-muted-foreground" />
              Marketing (Meta Pixel)
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">Enable Meta Pixel</Label>
                <p className="text-xs text-muted-foreground">
                  {page.cookie_consent_enabled === false
                    ? "Enable the cookie banner first to use the Meta Pixel."
                    : "Inject the Meta (Facebook) Pixel into the published site. Loads only after visitors accept marketing cookies."}
                </p>
              </div>
              <Switch
                checked={page.meta_pixel_enabled === true}
                disabled={page.cookie_consent_enabled === false}
                onCheckedChange={(checked) => {
                  updatePage({ meta_pixel_enabled: checked });
                }}
              />
            </div>

            {page.meta_pixel_enabled === true && page.cookie_consent_enabled !== false && (
              <div className="space-y-2">
                <Label htmlFor="meta_pixel_id" className="text-sm">
                  Pixel ID
                </Label>
                <Input
                  id="meta_pixel_id"
                  value={page.meta_pixel_id ?? ""}
                  onChange={(e) => {
                    updatePage({ meta_pixel_id: e.target.value });
                  }}
                  placeholder="1234567890"
                />
              </div>
            )}
          </AccordionContent>
        </AccordionItem>

        {/* Google (Analytics + Ads) */}
        <AccordionItem value="google-tags" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <LineChart className="h-4 w-4 text-muted-foreground" />
              Google (Analytics + Ads)
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">Enable Google tags</Label>
                <p className="text-xs text-muted-foreground">
                  {page.cookie_consent_enabled === false
                    ? "Enable the cookie banner first to use Google tags."
                    : "Inject GA4 + Google Ads (gtag.js, no Tag Manager) into the published site. Loads only after visitors accept marketing cookies."}
                </p>
              </div>
              <Switch
                checked={page.google_tags_enabled === true}
                disabled={page.cookie_consent_enabled === false}
                onCheckedChange={(checked) => {
                  updatePage({ google_tags_enabled: checked });
                }}
              />
            </div>

            {page.google_tags_enabled === true && page.cookie_consent_enabled !== false && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="ga4_measurement_id" className="text-sm">
                    GA4 Measurement ID
                  </Label>
                  <Input
                    id="ga4_measurement_id"
                    value={page.ga4_measurement_id ?? ""}
                    onChange={(e) => {
                      updatePage({ ga4_measurement_id: e.target.value });
                    }}
                    placeholder="G-XXXXXXXXXX"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="google_ads_id" className="text-sm">
                    Google Ads ID (optional)
                  </Label>
                  <Input
                    id="google_ads_id"
                    value={page.google_ads_id ?? ""}
                    onChange={(e) => {
                      updatePage({ google_ads_id: e.target.value });
                    }}
                    placeholder="AW-XXXXXXXXX"
                  />
                </div>
                {(page.google_ads_id ?? "").trim() !== "" && (
                  <div className="space-y-2">
                    <Label htmlFor="google_ads_conversion_label" className="text-sm">
                      Ads Conversion Label
                    </Label>
                    <Input
                      id="google_ads_conversion_label"
                      value={page.google_ads_conversion_label ?? ""}
                      onChange={(e) => {
                        updatePage({ google_ads_conversion_label: e.target.value });
                      }}
                      placeholder="abcDEFGhiJ"
                    />
                    <p className="text-xs text-muted-foreground">
                      The label from your conversion action (the part after the slash in
                      &ldquo;AW-XXXX/label&rdquo;). One conversion fires on booking / WhatsApp
                      clicks and form submits.
                    </p>
                  </div>
                )}
              </>
            )}
          </AccordionContent>
        </AccordionItem>

        {/* Media */}
        <AccordionItem value="media" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-muted-foreground" />
              Media
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <MediaMigrationSection page={page} storeApi={storeApi} />
          </AccordionContent>
        </AccordionItem>

        {/* Color Maintenance */}
        <AccordionItem value="color-maintenance" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-muted-foreground" />
              Color Maintenance
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              Apply the current theme text color to all uncolored text across this
              page&apos;s sections. Custom colors are preserved.
            </p>
            <AlertDialog>
              <AlertDialogTrigger render={
                <Button variant="outline" size="sm" className="w-full">
                  Apply Theme Color to All Text
                </Button>
              } />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Apply theme color to all text?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This sets the current theme text color ({themeTextColor}) on all
                    text that doesn&apos;t have a custom color. Custom-colored text is
                    not changed. You can undo this with Ctrl+Z.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleApplyThemeColors}>Apply</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </AccordionContent>
        </AccordionItem>

      </Accordion>

      {/* Destructive-import confirmation */}
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => { if (!open) setPending(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Overwrite this page with the imported file?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending
                ? `"${pending.fileName}" will overwrite this page's settings, hero, theme and typography, and replace all ${String(pending.result.sectionCount)} section(s). The page URL slug is kept.${
                    pending.result.blogPosts.length > 0
                      ? ` ${String(pending.result.blogPosts.length)} blog post(s) will be imported and saved immediately (same-slug posts overwritten).`
                      : ""
                  } You can undo section changes with Ctrl+Z; page settings/sections aren't saved until you click Save.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={applyImport}>Import &amp; overwrite</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
