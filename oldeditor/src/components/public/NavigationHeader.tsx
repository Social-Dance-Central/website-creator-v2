import { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCSS } from "@/lib/public/colorUtils";
import { MobileMenu } from "./navigation/MobileMenu";
import { LanguageSwitcher, LanguageSwitcherStyle } from "./LanguageSwitcher";
import type { Section } from "@/types/page";

interface NavigationHeaderProps {
  logo?: string;
  logoAlt?: string;
  sections: Section[];
  backgroundColor?: string;
  textColor?: string;
  primaryColor?: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
  // Language support
  currentLanguage?: string;
  enabledLanguages?: string[];
  onLanguageChange?: (lang: string) => void;
  // Language switcher customization
  languageSwitcherPosition?: string;
  languageSwitcherStyle?: LanguageSwitcherStyle;
}

export interface NavItem {
  id: number;
  label: string;
  type: "scroll" | "page";
  target: string;
  children?: NavItem[];
}

export const NavigationHeader = ({
  logo,
  logoAlt,
  sections,
  backgroundColor = "#0F172A",
  textColor = "#FFFFFF",
  primaryColor = "#3B82F6",
  isPreview = false,
  onPreviewNavigate,
  currentLanguage,
  enabledLanguages,
  onLanguageChange,
  languageSwitcherPosition = "navbar",
  languageSwitcherStyle = "dropdown",
}: NavigationHeaderProps) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const location = useLocation();
  const navRef = useRef<HTMLDivElement>(null);
  
  // Only show language switcher in navbar if position is "navbar"
  const showLanguageSwitcherInNavbar = languageSwitcherPosition === "navbar";

  // Build navigation tree recursively
  const buildNavTree = (): NavItem[] => {
    // Step 1: Create NavItem for each visible section
    const navItemMap = new Map<number, NavItem>();
    
    sections.forEach((section) => {
      if (!section.show) return;
      const navMode = section.navigation_mode || "menu";
      if (navMode === "hidden") return;

      navItemMap.set(section.id, {
        id: section.id,
        label: section.label,
        type: navMode === "page" ? "page" : "scroll",
        target: navMode === "page" && section.page_slug ? `/${section.page_slug}` : section.id.toString(),
        children: [],
      });
    });

    // Step 2: Build tree by attaching children to parents
    const rootItems: NavItem[] = [];
    
    sections.forEach((section) => {
      if (!section.show) return;
      const navMode = section.navigation_mode || "menu";
      const navItem = navItemMap.get(section.id);
      if (!navItem) return;

      // Both "submenu" and "page-with-parent" get nested under their parent
      if ((navMode === "submenu" || navMode === "page") && section.parent_section_id) {
        const parent = navItemMap.get(section.parent_section_id);
        if (parent) {
          parent.children = parent.children || [];
          parent.children.push(navItem);
        } else if (navMode === "page") {
          // Fallback: if parent not found, add page to root
          rootItems.push(navItem);
        }
      } else if (navMode === "menu" || navMode === "page") {
        // Menu items and pages WITHOUT parent go to root
        rootItems.push(navItem);
      }
    });

    return rootItems;
  };

  const navItems = buildNavTree();

  // Calculate scroll progress
  useEffect(() => {
    const handleScroll = () => {
      const windowHeight = window.innerHeight;
      const documentHeight = document.documentElement.scrollHeight - windowHeight;
      const scrolled = window.scrollY;
      const progress = (scrolled / documentHeight) * 100;
      setScrollProgress(Math.min(progress, 100));
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToSection = (sectionId: string) => {
    if (isPreview) {
      const element = document.getElementById(`section-${sectionId}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
        setMobileMenuOpen(false);
      } else if (onPreviewNavigate) {
        // Element not on current page — navigate to main page, then scroll after render
        onPreviewNavigate(null);
        setMobileMenuOpen(false);
        let attempts = 0;
        const scrollAfterNav = () => {
          const target = document.getElementById(`section-${sectionId}`);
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

    if (location.pathname !== "/") {
      window.location.href = `/#section-${sectionId}`;
      return;
    }
    const element = document.getElementById(`section-${sectionId}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
      setMobileMenuOpen(false);
    }
  };

  const scrollToTop = () => {
    if (isPreview) {
      // In preview mode, content is inside a Radix ScrollArea viewport — scroll that instead of window
      const viewport = navRef.current?.closest('[data-radix-scroll-area-viewport]');
      if (viewport) {
        viewport.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavClick = (item: NavItem, e?: React.MouseEvent) => {
    if (item.type === "scroll") {
      e?.preventDefault();
      scrollToSection(item.target);
    }
    setMobileMenuOpen(false);
  };

  // Recursive desktop nav item renderer with hover-triggered flyouts
  const renderDesktopNavItem = (item: NavItem, depth = 0) => {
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
          
          {/* Dropdown/Flyout */}
          <div 
            className={`
              absolute ${isTopLevel ? 'top-full left-0 pt-2' : 'top-0 left-full pl-1'}
              opacity-0 invisible group-hover/nav:opacity-100 group-hover/nav:visible
              transition-all duration-200 z-50
            `}
          >
            <div
              className="min-w-[180px] rounded-lg shadow-lg border backdrop-blur-md py-1"
              style={{ 
                backgroundColor: `${toCSS(backgroundColor)}f0`,
                borderColor: `${toCSS(textColor)}22`
              }}
            >
              {/* Self link as first option */}
              {item.type === "scroll" ? (
                <button
                  onClick={(e) => handleNavClick(item, e)}
                  className="block w-full text-left px-4 py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ color: toCSS(textColor) }}
                >
                  {item.label}
                </button>
              ) : isPreview && onPreviewNavigate ? (
                <button
                  onClick={() => {
                    onPreviewNavigate(item.target.replace('/', ''));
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
                  onClick={() => handleNavClick(item)}
                  className="block w-full text-left px-4 py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ color: toCSS(textColor) }}
                >
                  {item.label}
                </Link>
              )}
              
              {/* Recursively render children */}
              {item.children?.map((child) => renderDesktopNavItem(child, depth + 1))}
            </div>
          </div>
        </div>
      );
    }

    // Leaf node (no children)
    if (item.type === "page") {
      if (isPreview && onPreviewNavigate) {
        return (
          <button
            key={item.id}
            onClick={() => {
              onPreviewNavigate(item.target.replace('/', ''));
              setMobileMenuOpen(false);
            }}
            className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? 'block w-full text-left px-4 py-2 hover:bg-white/10' : 'px-2 py-1'}`}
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
          onClick={() => setMobileMenuOpen(false)}
          className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? 'block w-full text-left px-4 py-2 hover:bg-white/10' : 'px-2 py-1'}`}
          style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1 }}
        >
          {item.label}
        </Link>
      );
    }

    return (
      <button
        key={item.id}
        onClick={(e) => handleNavClick(item, e)}
        className={`hover:opacity-80 transition-opacity font-medium ${depth > 0 ? 'block w-full text-left px-4 py-2 hover:bg-white/10' : 'px-2 py-1'}`}
        style={{ color: toCSS(textColor), opacity: depth > 0 ? 0.9 : 1 }}
      >
        {item.label}
      </button>
    );
  };

  return (
    <nav 
      ref={navRef}
      className="sticky top-0 z-50 border-b backdrop-blur-md"
      style={{ 
        backgroundColor: `${toCSS(backgroundColor)}80`,
        color: toCSS(textColor),
        borderBottomColor: `${toCSS(textColor)}22`
      }}
    >
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          {isPreview && onPreviewNavigate ? (
            <button
              onClick={() => {
                onPreviewNavigate(null);
                // Wait for React re-render before scrolling the ScrollArea viewport to top
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => scrollToTop());
                });
              }}
              className="flex-shrink-0"
            >
              {logo ? (
                <img src={logo} alt={logoAlt || "Logo"} className="h-10 w-auto object-contain" />
              ) : (
                <span className="text-xl font-bold">Logo</span>
              )}
            </button>
          ) : (
            <Link 
              to="/" 
              className="flex-shrink-0"
              onClick={(e) => {
                if (location.pathname === "/") {
                  e.preventDefault();
                  scrollToTop();
                }
              }}
            >
              {logo ? (
                <img src={logo} alt={logoAlt || "Logo"} className="h-10 w-auto object-contain" />
              ) : (
                <span className="text-xl font-bold">Logo</span>
              )}
            </Link>
          )}

          {/* Desktop Menu */}
          <div className="hidden md:flex items-center gap-4">
            {navItems.map((item) => renderDesktopNavItem(item))}
            
            {/* Language Switcher */}
            {showLanguageSwitcherInNavbar && enabledLanguages && enabledLanguages.length > 1 && currentLanguage && onLanguageChange && (
              <LanguageSwitcher
                currentLanguage={currentLanguage}
                enabledLanguages={enabledLanguages}
                onLanguageChange={onLanguageChange}
                textColor={textColor}
                backgroundColor={backgroundColor}
                displayStyle={languageSwitcherStyle}
              />
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-2">
            {/* Mobile Language Switcher */}
            {showLanguageSwitcherInNavbar && enabledLanguages && enabledLanguages.length > 1 && currentLanguage && onLanguageChange && (
              <LanguageSwitcher
                currentLanguage={currentLanguage}
                enabledLanguages={enabledLanguages}
                onLanguageChange={onLanguageChange}
                textColor={textColor}
                backgroundColor={backgroundColor}
                displayStyle={languageSwitcherStyle}
              />
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="hover:bg-transparent"
              style={{ color: toCSS(textColor) }}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </Button>
          </div>
        </div>

        {/* Mobile Menu Dropdown */}
        {mobileMenuOpen && (
          <MobileMenu
            navItems={navItems}
            textColor={textColor}
            isPreview={isPreview}
            onNavClick={handleNavClick}
            onPreviewNavigate={onPreviewNavigate}
            onClose={() => setMobileMenuOpen(false)}
          />
        )}
      </div>

      {/* Scroll Progress Bar */}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10">
        <div
          className="h-full transition-all duration-150"
          style={{ width: `${scrollProgress}%`, backgroundColor: toCSS(primaryColor) }}
        />
      </div>
    </nav>
  );
};
