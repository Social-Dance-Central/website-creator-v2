import { useState } from "react";
import { Link } from "react-router";
import { ChevronDown } from "lucide-react";
import { toCSS } from "@/lib/colors";
import type { NavItem } from "./NavigationHeader";

interface MobileMenuProps {
  navItems: NavItem[];
  textColor: string;
  isPreview: boolean;
  onNavClick: (item: NavItem, e?: React.MouseEvent) => void;
  onPreviewNavigate?: (slug: string | null) => void;
  onClose: () => void;
}

export function MobileMenu({
  navItems,
  textColor,
  isPreview,
  onNavClick,
  onPreviewNavigate,
  onClose,
}: MobileMenuProps) {
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());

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
    const plNested = String(16 + indent + 16);

    if (hasChildren) {
      return (
        <div key={item.id} className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleItem(item.id);
            }}
            className="flex items-center justify-between w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
            style={{
              color: toCSS(textColor),
              paddingLeft: `${pl}px`,
              paddingRight: "16px",
            }}
          >
            {item.label}
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isOpen && (
            <div
              className="border-l ml-4"
              style={{ borderLeftColor: `${toCSS(textColor)}22` }}
            >
              {/* Self link as first option */}
              {item.type === "scroll" ? (
                <a
                  href={`/#section-${item.target}`}
                  onClick={(e) => {
                    onNavClick(item, e);
                    onClose();
                  }}
                  className="block w-full text-left py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{
                    color: toCSS(textColor),
                    paddingLeft: `${plNested}px`,
                    paddingRight: "16px",
                  }}
                >
                  {item.label}
                </a>
              ) : isPreview && onPreviewNavigate ? (
                <button
                  onClick={() => {
                    onPreviewNavigate(item.target.replace("/", ""));
                    onClose();
                  }}
                  className="block w-full text-left py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{
                    color: toCSS(textColor),
                    paddingLeft: `${plNested}px`,
                    paddingRight: "16px",
                  }}
                >
                  {item.label}
                </button>
              ) : (
                <Link
                  to={item.target}
                  onClick={onClose}
                  className="block w-full text-left py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{
                    color: toCSS(textColor),
                    paddingLeft: `${plNested}px`,
                    paddingRight: "16px",
                  }}
                >
                  {item.label}
                </Link>
              )}

              {item.children?.map((child) => renderNavItem(child, depth + 1))}
            </div>
          )}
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
          }}
        >
          {item.label}
        </Link>
      );
    }

    return (
      <a
        key={item.id}
        href={`/#section-${item.target}`}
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
      style={{ borderTopColor: `${toCSS(textColor)}22` }}
    >
      {navItems.map((item) => renderNavItem(item))}
    </div>
  );
}
