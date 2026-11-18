import { useState, useEffect, useRef, useMemo, useId } from "react";
import { Link } from "react-router";
import { Menu, X, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCSS, withAlpha } from "@/lib/colors";
import { MobileMenu } from "./MobileMenu";
import { LanguageSwitcher, type LanguageSwitcherStyle } from "./LanguageSwitcher";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { useSiteNavigate } from "@/components/public/SiteNavigateContext";
import { goToSection, sectionHref } from "@/lib/public/section-navigation";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { cdnImage, handleImgVariantError, imgVariantRecoveryRef } from "@/lib/public/image-cdn";
import type { Section } from "@/types";
import type { NavItem } from "./navigation-types";
import { buildNavItems } from "./build-nav-items";
import type { NavbarStyleProps } from "@/lib/public/navbar-config";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

export type { NavItem } from "./navigation-types";

// Each nesting level of the desktop flyout needs its OWN Tailwind named group, so
// a submenu panel only reveals on hover of its own immediate trigger. A single
// shared group name (`group/nav`) made `group-hover/nav:*` — which compiles to a
// descendant-combinator selector — match EVERY nested panel at once: hovering one
// top-level menu auto-expanded all its nested submenus, which then overlapped.
// Tailwind v4 only generates variants it finds as literal strings in the source,
// so the depth-suffixed names are spelled out here rather than built dynamically.
// Depth beyond the list reuses the last name (menus are capped at ~5 levels).
const FLYOUT_GROUP = [
  "group/nav-0",
  "group/nav-1",
  "group/nav-2",
  "group/nav-3",
  "group/nav-4",
  "group/nav-5",
] as const;
const FLYOUT_PANEL_REVEAL = [
  "group-hover/nav-0:opacity-100 group-hover/nav-0:visible",
  "group-hover/nav-1:opacity-100 group-hover/nav-1:visible",
  "group-hover/nav-2:opacity-100 group-hover/nav-2:visible",
  "group-hover/nav-3:opacity-100 group-hover/nav-3:visible",
  "group-hover/nav-4:opacity-100 group-hover/nav-4:visible",
  "group-hover/nav-5:opacity-100 group-hover/nav-5:visible",
] as const;
const flyoutLevel = (depth: number) =>
  Math.min(Math.max(depth, 0), FLYOUT_GROUP.length - 1);

interface NavigationHeaderProps extends NavbarStyleProps {
  logo?: string;
  logoAlt?: string;
  sections: Section[];
  backgroundColor?: string;
  textColor?: string;
  primaryColor?: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
  /** Show a "Home" link (leftmost nav item) that navigates to the main page. */
  showHomeNavLink?: boolean;
  /** Label for the Home link; falls back to "Home" when blank. */
  homeNavLabel?: string;
  currentLanguage?: string;
  enabledLanguages?: string[];
  onLanguageChange?: (lang: string) => void;
  languageSwitcherPosition?: string;
  languageSwitcherStyle?: LanguageSwitcherStyle;
  /** Optional custom colors for the navbar switcher; fall back to nav text/background. */
  languageSwitcherTextColor?: string;
  languageSwitcherBgColor?: string;
}

/**
 * A hover-revealed dropdown/flyout for a nav item that has children. Top-level menus
 * open downward; nested submenus open to the right, but flip to open leftward when
 * they would overflow the right edge of the viewport — this is what keeps a deep
 * (up to 5-level) menu chain on-screen. Direction is measured from the trigger's
 * right edge + the panel width (both stable regardless of the panel's own position,
 * so the choice never oscillates). The panel keeps its layout while hidden
 * (`invisible` = visibility:hidden), so measuring on hover-in is reliable.
 */
function NavFlyoutGroup({
  isTopLevel,
  depth,
  trigger,
  backgroundColor,
  textColor,
  children,
}: {
  isTopLevel: boolean;
  depth: number;
  trigger: React.ReactNode;
  backgroundColor: string;
  textColor: string;
  children: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState(false);
  const level = flyoutLevel(depth);
  // `level` is clamped in-bounds; the `?? [0]` fallback (a known literal index, so
  // never undefined) just satisfies noUncheckedIndexedAccess for the template below.
  const groupName = FLYOUT_GROUP[level] ?? FLYOUT_GROUP[0];
  const panelReveal = FLYOUT_PANEL_REVEAL[level] ?? FLYOUT_PANEL_REVEAL[0];

  const measure = () => {
    if (isTopLevel || !containerRef.current || !panelRef.current) return;
    if (typeof window === "undefined") return;
    const containerRight = containerRef.current.getBoundingClientRect().right;
    const panelWidth = panelRef.current.offsetWidth;
    setFlip(containerRight + panelWidth > window.innerWidth - 8);
  };

  const position = isTopLevel
    ? "top-full left-0 pt-2"
    : flip
      ? "top-0 right-full pr-1"
      : "top-0 left-full pl-1";

  return (
    <div ref={containerRef} className={`relative ${groupName}`} onMouseEnter={measure}>
      {trigger}
      <div
        ref={panelRef}
        className={`absolute ${position} opacity-0 invisible ${panelReveal} transition-all duration-200 z-50`}
      >
        <div
          className="min-w-[180px] rounded-lg shadow-lg border backdrop-blur-md py-1"
          style={{
            backgroundColor: withAlpha(backgroundColor, 94),
            borderColor: withAlpha(textColor, 13),
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export function NavigationHeader({
  logo,
  logoAlt,
  sections,
  backgroundColor = "#0F172A",
  textColor = "#FFFFFF",
  primaryColor = "var(--primary)",
  isPreview = false,
  onPreviewNavigate,
  showHomeNavLink = false,
  homeNavLabel,
  currentLanguage,
  enabledLanguages,
  onLanguageChange,
  languageSwitcherPosition = "navbar",
  languageSwitcherStyle = "dropdown",
  languageSwitcherTextColor,
  languageSwitcherBgColor,
  // Navbar personalisation — defaults reproduce the pre-personalisation look, so
  // callers that don't spread buildNavbarProps() still get today's navbar.
  navLayout = "left",
  navSticky = true,
  navBackgroundOpacity = 90,
  navHeight = 64,
  navLogoHeight = 40,
  navShowBorder = true,
  navFullWidth = false,
  navFont,
  navLinkWeight = 500,
  navLinkSize = 16,
  navLinkUppercase = false,
  navLinkLetterSpacing = 0,
  navLinkHoverColor,
  navShowProgress = true,
  navProgressColor,
  navShowCta = false,
  navCtaLabel,
  navCtaTarget,
  navCtaType,
  navCtaStyle = "solid",
  navCtaBgColor,
  navCtaTextColor,
  navDropdownParentLink = false,
}: NavigationHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const uiLang = usePublicLanguageCode();
  const [scrollProgress, setScrollProgress] = useState(0);
  const navRef = useRef<HTMLDivElement>(null);

  // Publish the sticky navbar's REAL rendered height as `--nav-offset` on its
  // document root (the preview iframe's in the editor), so anchor jumps land just
  // below it for any height/layout (compact/tall/stacked, big logo, mobile bar):
  // sections use `scroll-margin-top: var(--nav-offset, 4rem)` and useHashScroll
  // reads it. A non-sticky navbar scrolls away, so it covers nothing → 0.
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const root = el.ownerDocument.documentElement;
    const apply = () => {
      const h = navSticky ? Math.round(el.getBoundingClientRect().height) : 0;
      root.style.setProperty("--nav-offset", `${String(h)}px`);
    };
    apply();
    if (typeof ResizeObserver === "undefined") {
      return () => { root.style.removeProperty("--nav-offset"); };
    }
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--nav-offset");
    };
  }, [navSticky]);
  // Scopes the optional hover-colour <style> to this navbar's links only.
  const hoverScopeId = useId().replace(/[^a-zA-Z0-9]/g, "");

  // Nav-specific link typography, merged into every link's inline style so it
  // beats the `font-medium` utility class on the anchors/buttons.
  const navLinkStyle: React.CSSProperties = {
    fontWeight: navLinkWeight,
    fontSize: `${String(navLinkSize)}px`,
    ...(navFont ? { fontFamily: `'${navFont}', system-ui, sans-serif` } : {}),
    ...(navLinkUppercase ? { textTransform: "uppercase" as const } : {}),
    ...(navLinkLetterSpacing ? { letterSpacing: `${String(navLinkLetterSpacing)}px` } : {}),
  };

  // Navbar CTA anchor (resolved once — this is not inside a .map, so the hook is
  // safe here). Returns null when no target is set.
  const ctaAnchor = useCtaAnchorProps(navCtaType, navCtaTarget, sections);
  const ctaColor = navCtaBgColor ?? toCSS(primaryColor);
  const ctaTextColor = navCtaTextColor ?? toCSS(backgroundColor);
  const ctaStyle: React.CSSProperties =
    navCtaStyle === "outline"
      ? { backgroundColor: "transparent", border: `1.5px solid ${ctaColor}`, color: ctaColor }
      : { backgroundColor: ctaColor, color: ctaTextColor };
  const showCtaButton = navShowCta && !!(navCtaLabel?.trim()) && ctaAnchor !== null;
  const ctaNode = showCtaButton ? (
    <Button
      size="sm"
      render={<a {...ctaAnchor} />}
      className="font-medium"
      style={ctaStyle}
    >
      {navCtaLabel}
    </Button>
  ) : null;
  // In the editor preview the page renders inside an <iframe>; scroll targets
  // must be resolved in that document, not the parent `document`.
  const previewDoc = usePreviewDocument();
  // Published site only: react-router's client-side navigate (null in preview /
  // editor / tests → the native `<a href>` performs the navigation).
  const siteNavigate = useSiteNavigate();

  const showLanguageSwitcherInNavbar = languageSwitcherPosition === "navbar";

  // Build navigation tree from sections (pure — shared with the app-mode menu)
  const navItems = useMemo<NavItem[]>(
    () => buildNavItems(sections, {
      showHomeNavLink,
      homeNavLabel: homeNavLabel?.trim() || t("chromeHome", uiLang),
      dropdownParentLink: navDropdownParentLink,
    }),
    [sections, showHomeNavLink, homeNavLabel, navDropdownParentLink, uiLang],
  );

  useEffect(() => {
    // In the editor preview the page scrolls inside an <iframe>, so track that
    // window's scroll — not the parent window's.
    const view = previewDoc.defaultView ?? window;
    const root = previewDoc.documentElement;
    let ticking = false;
    let lastValue = -1;

    const updateProgress = () => {
      ticking = false;
      const windowHeight = view.innerHeight;
      const documentHeight = root.scrollHeight - windowHeight;
      const progress = documentHeight > 0 ? (view.scrollY / documentHeight) * 100 : 0;
      const clamped = Math.min(progress, 100);
      const rounded = Math.round(clamped);
      if (rounded === lastValue) return;
      lastValue = rounded;
      setScrollProgress(rounded);
    };

    const handleScroll = () => {
      if (ticking) return;
      ticking = true;
      view.requestAnimationFrame(updateProgress);
    };

    view.addEventListener("scroll", handleScroll);
    updateProgress();
    return () => { view.removeEventListener("scroll", handleScroll); };
  }, [previewDoc]);

  const scrollToSection = (sectionId: string) => {
    goToSection(sectionId, {
      sections,
      doc: previewDoc,
      isPreview,
      onPreviewNavigate,
      onDone: () => { setMobileMenuOpen(false); },
    });
  };

  const scrollToTop = () => {
    // In the editor preview the page lives inside an <iframe>, so scroll its own
    // window (the parent `window` wouldn't move the previewed content).
    const view = previewDoc.defaultView ?? window;
    view.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNavClick = (item: NavItem, e?: React.MouseEvent) => {
    if (item.type === "home") {
      // Mirror the logo's home affordance. In the editor preview, reset the pane
      // to the main page and scroll to top; on the published site, follow the
      // <Link to="/"> unless already on "/" (then just smooth-scroll to top).
      if (isPreview && onPreviewNavigate) {
        if (e) e.preventDefault();
        onPreviewNavigate(null);
        requestAnimationFrame(() => { requestAnimationFrame(() => { scrollToTop(); }); });
        setMobileMenuOpen(false);
        return;
      }
      if (typeof window !== "undefined" && window.location.pathname === "/") {
        if (e) e.preventDefault();
        scrollToTop();
      }
      setMobileMenuOpen(false);
      return;
    }
    if (item.type === "scroll") {
      if (isPreview) {
        // Editor preview: scroll inside the iframe instead of following the
        // anchor (which would navigate the parent window).
        if (e) e.preventDefault();
        scrollToSection(item.target);
        return;
      }
      // Published site: prefer a client-side (no-reload) scroll / cross-page
      // navigation. Skip for modified / middle clicks so the native anchor can
      // still open a new tab as the user intends.
      const modified =
        !!e && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
      if (siteNavigate && !modified) {
        if (e) e.preventDefault();
        goToSection(item.target, {
          sections,
          doc: previewDoc,
          navigate: siteNavigate,
          onDone: () => { setMobileMenuOpen(false); },
        });
        return;
      }
    }
    // Fallback (no navigate context / page items / modified click): the native
    // `<a href>` anchor performs the navigation.
    setMobileMenuOpen(false);
  };

  // Recursive desktop nav item renderer
  const renderDesktopNavItem = (item: NavItem, depth = 0): React.ReactNode => {
    const hasChildren = item.children && item.children.length > 0;
    const isTopLevel = depth === 0;

    if (hasChildren) {
      const triggerClassName =
        "flex items-center gap-1 hover:opacity-80 transition-opacity font-medium px-2 py-1";
      const triggerStyle = { color: toCSS(textColor), ...navLinkStyle };
      const chevron = isTopLevel ? (
        <ChevronDown className="h-4 w-4 transition-transform group-hover/nav-0:rotate-180" />
      ) : (
        <ChevronRight className="h-4 w-4" />
      );

      // The trigger navigates to the item's own destination on click, while
      // hover reveals the dropdown of children (a duplicate "self link" is only
      // added when the site opts in — navDropdownParentLink, see buildNavItems).
      const trigger =
        item.type === "external" ? (
          <a
            href={item.target}
            target={item.newTab !== false ? "_blank" : undefined}
            rel={item.newTab !== false ? "noopener noreferrer" : undefined}
            className={triggerClassName}
            style={triggerStyle}
          >
            {item.label}
            {chevron}
          </a>
        ) : item.type === "page" ? (
          isPreview && onPreviewNavigate ? (
            <button
              onClick={() => {
                onPreviewNavigate(item.target.replace("/", ""));
                setMobileMenuOpen(false);
              }}
              className={triggerClassName}
              style={triggerStyle}
            >
              {item.label}
              {chevron}
            </button>
          ) : (
            <Link
              to={item.target}
              onClick={() => { setMobileMenuOpen(false); }}
              className={triggerClassName}
              style={triggerStyle}
            >
              {item.label}
              {chevron}
            </Link>
          )
        ) : (
          <a
            href={sectionHref(item.target, sections)}
            onClick={(e) => { handleNavClick(item, e); }}
            className={triggerClassName}
            style={triggerStyle}
          >
            {item.label}
            {chevron}
          </a>
        );

      return (
        <NavFlyoutGroup
          key={item.id}
          isTopLevel={isTopLevel}
          depth={depth}
          trigger={trigger}
          backgroundColor={backgroundColor}
          textColor={textColor}
        >
          {item.children?.map((child) => renderDesktopNavItem(child, depth + 1))}
        </NavFlyoutGroup>
      );
    }

    // Leaf node
    if (item.type === "home") {
      // Home is always top-level (depth 0), so no depth-based styling variants.
      return isPreview && onPreviewNavigate ? (
        <button
          key={item.id}
          onClick={(e) => { handleNavClick(item, e); }}
          className="hover:opacity-80 transition-opacity font-medium px-2 py-1"
          style={{ color: toCSS(textColor), ...navLinkStyle }}
        >
          {item.label}
        </button>
      ) : (
        <Link
          key={item.id}
          to="/"
          onClick={(e) => { handleNavClick(item, e); }}
          className="hover:opacity-80 transition-opacity font-medium px-2 py-1"
          style={{ color: toCSS(textColor), ...navLinkStyle }}
        >
          {item.label}
        </Link>
      );
    }
    if (item.type === "external") {
      const newTab = item.newTab !== false;
      return (
        <a
          key={item.id}
          href={item.target}
          target={newTab ? "_blank" : undefined}
          rel={newTab ? "noopener noreferrer" : undefined}
          onClick={() => { setMobileMenuOpen(false); }}
          className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? "block w-full text-left px-4 py-2 hover:bg-white/10" : "px-2 py-1"}`}
          style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1, ...navLinkStyle }}
        >
          {item.label}
        </a>
      );
    }
    if (item.type === "page") {
      if (isPreview && onPreviewNavigate) {
        return (
          <button
            key={item.id}
            onClick={() => {
              onPreviewNavigate(item.target.replace("/", ""));
              setMobileMenuOpen(false);
            }}
            className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? "block w-full text-left px-4 py-2 hover:bg-white/10" : "px-2 py-1"}`}
            style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1, ...navLinkStyle }}
          >
            {item.label}
          </button>
        );
      }
      return (
        <Link
          key={item.id}
          to={item.target}
          onClick={() => { setMobileMenuOpen(false); }}
          className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? "block w-full text-left px-4 py-2 hover:bg-white/10" : "px-2 py-1"}`}
          style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1, ...navLinkStyle }}
        >
          {item.label}
        </Link>
      );
    }

    return (
      <a
        key={item.id}
        href={sectionHref(item.target, sections)}
        onClick={(e) => { handleNavClick(item, e); }}
        className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? "block w-full text-left px-4 py-2 hover:bg-white/10" : "px-2 py-1"}`}
        style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1, ...navLinkStyle }}
      >
        {item.label}
      </a>
    );
  };

  const langSwitcherNode =
    showLanguageSwitcherInNavbar &&
    enabledLanguages &&
    enabledLanguages.length > 1 &&
    currentLanguage &&
    onLanguageChange ? (
      <LanguageSwitcher
        currentLanguage={currentLanguage}
        enabledLanguages={enabledLanguages}
        onLanguageChange={onLanguageChange}
        textColor={languageSwitcherTextColor ?? textColor}
        backgroundColor={languageSwitcherBgColor ?? backgroundColor}
        displayStyle={languageSwitcherStyle}
      />
    ) : null;

  // Logo (shared by the desktop bar and the constant mobile bar). Inner image /
  // fallback is identical; only the click behaviour differs in preview.
  const logoInner = logo ? (
    <img
      src={cdnImage(logo, { width: 400, profile: "nearLossless" })}
      alt={logoAlt ?? t("chromeLogo", uiLang)}
      decoding="async"
      onError={handleImgVariantError(logo)}
      ref={imgVariantRecoveryRef(logo)}
      className="w-auto object-contain"
      style={{ height: `${String(navLogoHeight)}px` }}
    />
  ) : (
    <span className="text-xl font-bold">Logo</span>
  );
  const logoNode =
    isPreview && onPreviewNavigate ? (
      <button
        onClick={() => {
          onPreviewNavigate(null);
          requestAnimationFrame(() => { requestAnimationFrame(() => { scrollToTop(); }); });
        }}
        className="flex-shrink-0"
      >
        {logoInner}
      </button>
    ) : (
      <Link
        to="/"
        className="flex-shrink-0"
        onClick={(e: React.MouseEvent<HTMLAnchorElement>) => {
          if (window.location.pathname === "/") {
            e.preventDefault();
            scrollToTop();
          }
        }}
      >
        {logoInner}
      </Link>
    );

  // Nav links wrapped in the data-nav-links scope — REQUIRED so the optional
  // hover-colour <style> (which targets `[data-nav-links] a`) can't recolour the
  // CTA / language switcher.
  const renderLinksGroup = (items: NavItem[], className = "flex items-center gap-4") => (
    <div data-nav-links className={className}>
      {items.map((item) => renderDesktopNavItem(item))}
    </div>
  );
  const trailingNode = (
    <>
      {langSwitcherNode}
      {ctaNode}
    </>
  );

  // Desktop bar (hidden on mobile), arranged by navLayout. The mobile bar below is
  // constant across every layout: logo left, hamburger right.
  const barHeightStyle = { height: `${String(navHeight)}px` };
  let desktopBar: React.ReactNode;
  if (navLayout === "stacked") {
    // Logo on top, centred links on a second row. Auto height (min = navHeight) so
    // the two rows are never clipped.
    desktopBar = (
      <div
        className="hidden md:flex flex-col items-center justify-center gap-2 py-3"
        style={{ minHeight: `${String(navHeight)}px` }}
      >
        {logoNode}
        <div className="flex items-center gap-4">
          {renderLinksGroup(navItems)}
          {trailingNode}
        </div>
      </div>
    );
  } else if (navLayout === "centered") {
    // Logo left, links centred, trailing (CTA / language) right.
    desktopBar = (
      <div className="hidden md:flex items-center justify-between" style={barHeightStyle}>
        {logoNode}
        <div className="flex flex-1 items-center justify-center">
          {renderLinksGroup(navItems)}
        </div>
        <div className="flex items-center gap-4">{trailingNode}</div>
      </div>
    );
  } else if (navLayout === "split") {
    // Logo centred, links split evenly to its left and right; trailing on the far right.
    const mid = Math.ceil(navItems.length / 2);
    const leftItems = navItems.slice(0, mid);
    const rightItems = navItems.slice(mid);
    desktopBar = (
      <div className="hidden md:flex items-center justify-between" style={barHeightStyle}>
        {renderLinksGroup(leftItems, "flex flex-1 items-center gap-4")}
        {logoNode}
        <div className="flex flex-1 items-center justify-end gap-4">
          {renderLinksGroup(rightItems)}
          {trailingNode}
        </div>
      </div>
    );
  } else {
    // "left" (default) — logo left, links + CTA right (the pre-personalisation navbar).
    desktopBar = (
      <div className="hidden md:flex items-center justify-between" style={barHeightStyle}>
        {logoNode}
        <div className="flex items-center gap-4">
          {renderLinksGroup(navItems)}
          {trailingNode}
        </div>
      </div>
    );
  }

  return (
    <nav
      ref={navRef}
      data-nav-scope={hoverScopeId}
      className={`${navSticky ? "sticky top-0 " : ""}z-50${navShowBorder ? " border-b" : ""}`}
      style={{
        // Near-opaque background instead of a live `backdrop-filter` blur: the blur
        // forced the browser to re-composite everything behind the sticky header on
        // every scroll frame (measured worst frame ~424ms → ~245ms once removed).
        backgroundColor: withAlpha(backgroundColor, navBackgroundOpacity),
        color: toCSS(textColor),
        ...(navShowBorder ? { borderBottomColor: withAlpha(textColor, 13) } : {}),
        // The hover colour travels as a custom property on a style OBJECT, never as
        // CSS text: a stored value cannot close the rule below and add global CSS.
        // buildNavbarProps also runs it through toCssColor.
        ...(navLinkHoverColor ? { "--nav-hover": navLinkHoverColor } : {}),
      } as React.CSSProperties}
    >
      {/* Optional custom link hover colour, scoped to this navbar's desktop links.
          Without it, links keep the default `hover:opacity-80` dim. The rule text is
          static (only the useId scope, stripped to [a-zA-Z0-9]); the colour is read
          from the --nav-hover custom property. */}
      {navLinkHoverColor && (
        <style>{`[data-nav-scope="${hoverScopeId}"] [data-nav-links] a:hover,[data-nav-scope="${hoverScopeId}"] [data-nav-links] button:hover{color:var(--nav-hover) !important;opacity:1 !important}`}</style>
      )}
      <div className={navFullWidth ? "px-4" : "container mx-auto px-4"}>
        {desktopBar}

        {/* Mobile bar — constant across layouts: logo left, hamburger right. */}
        <div className="flex md:hidden items-center justify-between" style={barHeightStyle}>
          {logoNode}
          <div className="flex items-center gap-2">
            {ctaNode}
            {langSwitcherNode}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => { setMobileMenuOpen(!mobileMenuOpen); }}
              className="hover:bg-transparent"
              style={{ color: toCSS(textColor) }}
              aria-label={t(mobileMenuOpen ? "chromeCloseMenu" : "chromeOpenMenu", uiLang)}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </Button>
          </div>
        </div>

        {/* Mobile dropdown */}
        {mobileMenuOpen && (
          <MobileMenu
            navItems={navItems}
            textColor={textColor}
            isPreview={isPreview}
            onNavClick={handleNavClick}
            onPreviewNavigate={onPreviewNavigate}
            onClose={() => { setMobileMenuOpen(false); }}
            sections={sections}
            linkStyle={navLinkStyle}
          />
        )}
      </div>

      {/* Scroll progress bar */}
      {navShowProgress && (
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10">
          <div
            className="h-full transition-all duration-150"
            style={{ width: `${String(scrollProgress)}%`, backgroundColor: navProgressColor ?? toCSS(primaryColor) }}
          />
        </div>
      )}
    </nav>
  );
}
