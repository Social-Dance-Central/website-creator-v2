import { useState, useEffect, useRef, useMemo } from "react";
import { Link } from "react-router";
import { Menu, X, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCSS } from "@/lib/colors";
import { MobileMenu } from "./MobileMenu";
import { LanguageSwitcher, type LanguageSwitcherStyle } from "./LanguageSwitcher";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import type { Section } from "@/types";

interface NavigationHeaderProps {
  logo?: string;
  logoAlt?: string;
  sections: Section[];
  backgroundColor?: string;
  textColor?: string;
  primaryColor?: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
  currentLanguage?: string;
  enabledLanguages?: string[];
  onLanguageChange?: (lang: string) => void;
  languageSwitcherPosition?: string;
  languageSwitcherStyle?: LanguageSwitcherStyle;
}

export interface NavItem {
  id: string;
  label: string;
  type: "scroll" | "page";
  target: string;
  children?: NavItem[];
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
  currentLanguage,
  enabledLanguages,
  onLanguageChange,
  languageSwitcherPosition = "navbar",
  languageSwitcherStyle = "dropdown",
}: NavigationHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const navRef = useRef<HTMLDivElement>(null);
  // In the editor preview the page renders inside an <iframe>; scroll targets
  // must be resolved in that document, not the parent `document`.
  const previewDoc = usePreviewDocument();

  const showLanguageSwitcherInNavbar = languageSwitcherPosition === "navbar";

  // Build navigation tree from sections (pure — depends only on `sections`)
  const navItems = useMemo<NavItem[]>(() => {
    const navItemMap = new Map<string, NavItem>();

    sections.forEach((section) => {
      if (!section.show) return;
      const navMode = section.navigation_mode ?? "menu";
      if (navMode === "hidden") return;

      navItemMap.set(section.id, {
        id: section.id,
        label: section.label,
        type: navMode === "page" ? "page" : "scroll",
        target:
          navMode === "page" && section.page_slug
            ? `/${section.page_slug}`
            : section.id,
        children: [],
      });
    });

    const rootItems: NavItem[] = [];

    sections.forEach((section) => {
      if (!section.show) return;
      const navMode = section.navigation_mode ?? "menu";
      const navItem = navItemMap.get(section.id);
      if (!navItem) return;

      if (
        (navMode === "submenu" || navMode === "page") &&
        section.parent_section_id
      ) {
        const parent = navItemMap.get(section.parent_section_id);
        if (parent) {
          parent.children = parent.children ?? [];
          parent.children.push(navItem);
        } else if (navMode === "page") {
          rootItems.push(navItem);
        }
      } else if (navMode === "menu" || navMode === "page") {
        rootItems.push(navItem);
      }
    });

    return rootItems;
  }, [sections]);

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
    if (isPreview) {
      const element = previewDoc.getElementById(`section-${sectionId}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
        setMobileMenuOpen(false);
      } else if (onPreviewNavigate) {
        onPreviewNavigate(null);
        setMobileMenuOpen(false);
        let attempts = 0;
        const scrollAfterNav = () => {
          const target = previewDoc.getElementById(`section-${sectionId}`);
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          } else if (++attempts < 60) {
            requestAnimationFrame(scrollAfterNav);
          }
        };
        requestAnimationFrame(scrollAfterNav);
      }
      return;
    }

    if (window.location.pathname !== "/") {
      window.location.href = `/#section-${sectionId}`;
      return;
    }
    const element = previewDoc.getElementById(`section-${sectionId}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
      setMobileMenuOpen(false);
    }
  };

  const scrollToTop = () => {
    // In the editor preview the page lives inside an <iframe>, so scroll its own
    // window (the parent `window` wouldn't move the previewed content).
    const view = previewDoc.defaultView ?? window;
    view.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNavClick = (item: NavItem, e?: React.MouseEvent) => {
    if (item.type === "scroll") {
      if (e) e.preventDefault();
      scrollToSection(item.target);
    }
    setMobileMenuOpen(false);
  };

  // Recursive desktop nav item renderer
  const renderDesktopNavItem = (item: NavItem, depth = 0): React.ReactNode => {
    const hasChildren = item.children && item.children.length > 0;
    const isTopLevel = depth === 0;

    if (hasChildren) {
      return (
        <div key={item.id} className="relative group/nav">
          <button
            className="flex items-center gap-1 hover:opacity-80 transition-opacity font-medium px-2 py-1"
            style={{ color: toCSS(textColor) }}
          >
            {item.label}
            {isTopLevel ? (
              <ChevronDown className="h-4 w-4 transition-transform group-hover/nav:rotate-180" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          {/* Dropdown / flyout */}
          <div
            className={`absolute ${isTopLevel ? "top-full left-0 pt-2" : "top-0 left-full pl-1"} opacity-0 invisible group-hover/nav:opacity-100 group-hover/nav:visible transition-all duration-200 z-50`}
          >
            <div
              className="min-w-[180px] rounded-lg shadow-lg border backdrop-blur-md py-1"
              style={{
                backgroundColor: `${toCSS(backgroundColor)}f0`,
                borderColor: `${toCSS(textColor)}22`,
              }}
            >
              {/* Self link */}
              {item.type === "scroll" ? (
                <button
                  onClick={(e) => { handleNavClick(item, e); }}
                  className="block w-full text-left px-4 py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ color: toCSS(textColor) }}
                >
                  {item.label}
                </button>
              ) : isPreview && onPreviewNavigate ? (
                <button
                  onClick={() => {
                    onPreviewNavigate(item.target.replace("/", ""));
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-4 py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ color: toCSS(textColor) }}
                >
                  {item.label}
                </button>
              ) : (
                <Link
                  to={item.target}
                  onClick={() => { handleNavClick(item); }}
                  className="block w-full text-left px-4 py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ color: toCSS(textColor) }}
                >
                  {item.label}
                </Link>
              )}

              {item.children?.map((child) => renderDesktopNavItem(child, depth + 1))}
            </div>
          </div>
        </div>
      );
    }

    // Leaf node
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
            style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1 }}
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
          style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1 }}
        >
          {item.label}
        </Link>
      );
    }

    return (
      <button
        key={item.id}
        onClick={(e) => { handleNavClick(item, e); }}
        className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? "block w-full text-left px-4 py-2 hover:bg-white/10" : "px-2 py-1"}`}
        style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1 }}
      >
        {item.label}
      </button>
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
        textColor={textColor}
        backgroundColor={backgroundColor}
        displayStyle={languageSwitcherStyle}
      />
    ) : null;

  return (
    <nav
      ref={navRef}
      className="sticky top-0 z-50 border-b backdrop-blur-md"
      style={{
        backgroundColor: `${toCSS(backgroundColor)}80`,
        color: toCSS(textColor),
        borderBottomColor: `${toCSS(textColor)}22`,
      }}
    >
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          {isPreview && onPreviewNavigate ? (
            <button
              onClick={() => {
                onPreviewNavigate(null);
                requestAnimationFrame(() => { requestAnimationFrame(() => { scrollToTop(); }); });
              }}
              className="flex-shrink-0"
            >
              {logo ? (
                <img src={logo} alt={logoAlt ?? "Logo"} className="h-10 w-auto object-contain" />
              ) : (
                <span className="text-xl font-bold">Logo</span>
              )}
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
              {logo ? (
                <img src={logo} alt={logoAlt ?? "Logo"} className="h-10 w-auto object-contain" />
              ) : (
                <span className="text-xl font-bold">Logo</span>
              )}
            </Link>
          )}

          {/* Desktop menu */}
          <div className="hidden md:flex items-center gap-4">
            {navItems.map((item) => renderDesktopNavItem(item))}
            {langSwitcherNode}
          </div>

          {/* Mobile controls */}
          <div className="md:hidden flex items-center gap-2">
            {langSwitcherNode}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => { setMobileMenuOpen(!mobileMenuOpen); }}
              className="hover:bg-transparent"
              style={{ color: toCSS(textColor) }}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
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
          />
        )}
      </div>

      {/* Scroll progress bar */}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10">
        <div
          className="h-full transition-all duration-150"
          style={{ width: `${String(scrollProgress)}%`, backgroundColor: toCSS(primaryColor) }}
        />
      </div>
    </nav>
  );
}
