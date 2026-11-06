import { useState } from "react";
import { Link } from "react-router";
import { ChevronDown } from "lucide-react";
import { toCSS, withAlpha } from "@/lib/colors";
import { sectionHref } from "@/lib/public/section-navigation";
import type { Section } from "@/types";
import type { NavItem } from "./navigation-types";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { tf } from "@/lib/public/ui-strings";

interface MobileMenuProps {
  navItems: NavItem[];
  textColor: string;
  isPreview: boolean;
  onNavClick: (item: NavItem, e?: React.MouseEvent) => void;
  onPreviewNavigate?: (slug: string | null) => void;
  onClose: () => void;
  /** All sections — used to build page-aware `<a href>` fallbacks for scroll items. */
  sections?: Section[];
  /** Nav-specific link typography (font/weight/size/spacing/case) from the navbar. */
  linkStyle?: React.CSSProperties;
}

export function MobileMenu({
  navItems,
  textColor,
  isPreview,
  onNavClick,
  onPreviewNavigate,
  onClose,
  sections = [],
  linkStyle,
}: MobileMenuProps) {
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());
  const lang = usePublicLanguageCode();

  const toggleItem = (id: string) => {
    setOpenItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const renderNavItem = (item: NavItem, depth = 0): React.ReactNode => {
    const hasChildren = item.children && item.children.length > 0;
    const isOpen = openItems.has(item.id);
    const indent = depth * 16;
    const pl = String(16 + indent);

    if (hasChildren) {
      // The label navigates to the item's own destination; a separate chevron
      // button toggles the child accordion (a duplicate "self link" is only added
      // when the site opts in — navDropdownParentLink in NavigationHeader).
      const labelClassName =
        "flex-1 text-left py-3 hover:bg-white/10 transition-colors font-medium";
      const labelStyle = {
        color: toCSS(textColor),
        paddingLeft: `${pl}px`,
        paddingRight: "8px",
        ...linkStyle,
      };
      const labelNode =
        item.type === "external" ? (
          <a
            href={item.target}
            target={item.newTab !== false ? "_blank" : undefined}
            rel={item.newTab !== false ? "noopener noreferrer" : undefined}
            onClick={onClose}
            className={labelClassName}
            style={labelStyle}
          >
            {item.label}
          </a>
        ) : item.type === "scroll" ? (
          <a
            href={sectionHref(item.target, sections)}
            onClick={(e) => {
              onNavClick(item, e);
              onClose();
            }}
            className={labelClassName}
            style={labelStyle}
          >
            {item.label}
          </a>
        ) : isPreview && onPreviewNavigate ? (
          <button
            onClick={() => {
              onPreviewNavigate(item.target.replace("/", ""));
              onClose();
            }}
            className={labelClassName}
            style={labelStyle}
          >
            {item.label}
          </button>
        ) : (
          <Link to={item.target} onClick={onClose} className={labelClassName} style={labelStyle}>
            {item.label}
          </Link>
        );

      return (
        <div key={item.id} className="relative">
          <div className="flex items-center">
            {labelNode}
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleItem(item.id);
              }}
              aria-label={tf("chromeToggleSubmenu", lang, { label: item.label })}
              aria-expanded={isOpen}
              className="py-3 pr-4 pl-2 hover:bg-white/10 transition-colors"
              style={{ color: toCSS(textColor) }}
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          {isOpen && (
            <div
              className="border-l ml-4"
              style={{ borderLeftColor: withAlpha(textColor, 13) }}
            >
              {item.children?.map((child) => renderNavItem(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    // Leaf node
    if (item.type === "home") {
      const cls = "block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium";
      const st = {
        color: toCSS(textColor),
        paddingLeft: `${pl}px`,
        paddingRight: "16px",
        ...linkStyle,
      };
      return isPreview && onPreviewNavigate ? (
        <button
          key={item.id}
          onClick={(e) => { onNavClick(item, e); onClose(); }}
          className={cls}
          style={st}
        >
          {item.label}
        </button>
      ) : (
        <Link
          key={item.id}
          to="/"
          onClick={(e) => { onNavClick(item, e); onClose(); }}
          className={cls}
          style={st}
        >
          {item.label}
        </Link>
      );
    }
    if (item.type === "external") {
      return (
        <a
          key={item.id}
          href={item.target}
          target={item.newTab !== false ? "_blank" : undefined}
          rel={item.newTab !== false ? "noopener noreferrer" : undefined}
          onClick={onClose}
          className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
          style={{
            color: toCSS(textColor),
            paddingLeft: `${pl}px`,
            paddingRight: "16px",
            opacity: depth > 0 ? 0.9 : 1,
            ...linkStyle,
          }}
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
              onClose();
            }}
            className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
            style={{
              color: toCSS(textColor),
              paddingLeft: `${pl}px`,
              paddingRight: "16px",
              opacity: depth > 0 ? 0.9 : 1,
            }}
          >
            {item.label}
          </button>
        );
      }
      return (
        <Link
          key={item.id}
          to={item.target}
          onClick={onClose}
          className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
          style={{
            color: toCSS(textColor),
            paddingLeft: `${pl}px`,
            paddingRight: "16px",
            opacity: depth > 0 ? 0.9 : 1,
            ...linkStyle,
          }}
        >
          {item.label}
        </Link>
      );
    }

    return (
      <a
        key={item.id}
        href={sectionHref(item.target, sections)}
        onClick={(e) => {
          onNavClick(item, e);
          onClose();
        }}
        className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
        style={{
          color: toCSS(textColor),
          paddingLeft: `${pl}px`,
          paddingRight: "16px",
          opacity: depth > 0 ? 0.9 : 1,
        }}
      >
        {item.label}
      </a>
    );
  };

  return (
    <div
      className="md:hidden py-4 border-t backdrop-blur-md"
      style={{ borderTopColor: withAlpha(textColor, 13) }}
    >
      {navItems.map((item) => renderNavItem(item))}
    </div>
  );
}
