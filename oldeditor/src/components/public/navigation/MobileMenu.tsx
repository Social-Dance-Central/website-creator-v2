/**
 * @file MobileMenu.tsx
 * @description Mobile navigation menu component with recursive accordion-style nesting.
 */

import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { toCSS } from "@/lib/public/colorUtils";
import type { NavItem } from "../NavigationHeader";

interface MobileMenuProps {
  navItems: NavItem[];
  textColor: string;
  isPreview: boolean;
  onNavClick: (item: NavItem, e?: React.MouseEvent) => void;
  onPreviewNavigate?: (slug: string | null) => void;
  onClose: () => void;
}

export const MobileMenu = ({
  navItems,
  textColor,
  isPreview,
  onNavClick,
  onPreviewNavigate,
  onClose,
}: MobileMenuProps) => {
  const [openItems, setOpenItems] = useState<Set<number>>(new Set());

  const toggleItem = (id: number) => {
    setOpenItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const renderNavItem = (item: NavItem, depth = 0) => {
    const hasChildren = item.children && item.children.length > 0;
    const isOpen = openItems.has(item.id);
    const indent = depth * 16;

    if (hasChildren) {
      return (
        <div key={item.id} className="relative">
          {/* Toggle button for parent with children */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleItem(item.id);
            }}
            className="flex items-center justify-between w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
            style={{ 
              color: toCSS(textColor),
              paddingLeft: `${16 + indent}px`,
              paddingRight: '16px'
            }}
          >
            {item.label}
            <ChevronDown 
              className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} 
            />
          </button>

          {/* Expanded accordion content */}
          {isOpen && (
            <div 
              className="border-l ml-4"
              style={{ borderLeftColor: `${toCSS(textColor)}22` }}
            >
              {/* Self link as first option */}
              {item.type === "scroll" ? (
                <button
                  onClick={(e) => {
                    onNavClick(item, e);
                    onClose();
                  }}
                  className="block w-full text-left py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ 
                    color: toCSS(textColor),
                    paddingLeft: `${16 + indent + 16}px`,
                    paddingRight: '16px'
                  }}
                >
                  {item.label}
                </button>
              ) : isPreview && onPreviewNavigate ? (
                <button
                  onClick={() => {
                    onPreviewNavigate(item.target.replace('/', ''));
                    onClose();
                  }}
                  className="block w-full text-left py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ 
                    color: toCSS(textColor),
                    paddingLeft: `${16 + indent + 16}px`,
                    paddingRight: '16px'
                  }}
                >
                  {item.label}
                </button>
              ) : (
                <Link
                  to={item.target}
                  onClick={() => onClose()}
                  className="block w-full text-left py-2 hover:bg-white/10 transition-colors font-medium"
                  style={{ 
                    color: toCSS(textColor),
                    paddingLeft: `${16 + indent + 16}px`,
                    paddingRight: '16px'
                  }}
                >
                  {item.label}
                </Link>
              )}

              {/* Recursively render children */}
              {item.children?.map((child) => renderNavItem(child, depth + 1))}
            </div>
          )}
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
              onClose();
            }}
            className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
            style={{ 
              color: toCSS(textColor),
              paddingLeft: `${16 + indent}px`,
              paddingRight: '16px',
              opacity: depth > 0 ? 0.9 : 1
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
          onClick={() => onClose()}
          className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
          style={{ 
            color: toCSS(textColor),
            paddingLeft: `${16 + indent}px`,
            paddingRight: '16px',
            opacity: depth > 0 ? 0.9 : 1
          }}
        >
          {item.label}
        </Link>
      );
    }

    return (
      <button
        key={item.id}
        onClick={(e) => {
          onNavClick(item, e);
          onClose();
        }}
        className="block w-full text-left py-3 hover:bg-white/10 transition-colors font-medium"
        style={{ 
          color: toCSS(textColor),
          paddingLeft: `${16 + indent}px`,
          paddingRight: '16px',
          opacity: depth > 0 ? 0.9 : 1
        }}
      >
        {item.label}
      </button>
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
};
