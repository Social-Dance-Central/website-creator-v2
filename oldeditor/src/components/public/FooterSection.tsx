/**
 * @file FooterSection.tsx
 * @description Footer component with business info, social links, and legal links.
 * Adapts colors to match page design and includes cookie consent.
 */

import { Facebook, Instagram, Twitter, Youtube, Music, Linkedin, MessageCircle, Pin, AtSign } from "lucide-react";
import { CookieConsent } from "./CookieConsent";
import type { FooterLink, Page, SocialLink } from "@/types/page";

interface FooterSectionProps {
  page: Page;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorSecondaryText: string;
  effectiveColorLink: string;
  effectiveColorPrimary: string;
  effectiveColorText: string;
  fontHeading: string;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string) => void;
  /** Optional language switcher element to render */
  languageSwitcher?: React.ReactNode;
}

export const FooterSection = ({
  page,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorSecondaryText,
  effectiveColorLink,
  effectiveColorPrimary,
  effectiveColorText,
  fontHeading,
  isPreview = false,
  onPreviewNavigate,
  languageSwitcher,
}: FooterSectionProps) => {
  const getSocialIcon = (platform: string) => {
    switch (platform) {
      case "facebook": return <Facebook className="h-5 w-5" />;
      case "instagram": return <Instagram className="h-5 w-5" />;
      case "twitter": return <Twitter className="h-5 w-5" />;
      case "youtube": return <Youtube className="h-5 w-5" />;
      case "tiktok": return <Music className="h-5 w-5" />;
      case "linkedin": return <Linkedin className="h-5 w-5" />;
      case "threads": return <AtSign className="h-5 w-5" />;
      case "pinterest": return <Pin className="h-5 w-5" />;
      case "whatsapp": return <MessageCircle className="h-5 w-5" />;
      default: return null;
    }
  };

  return (
    <footer 
      className="border-t py-12"
      style={{ 
        backgroundColor: effectiveColorFooterBg,
        borderColor: effectiveColorBorder,
      }}
    >
      <div className="container mx-auto px-6">
        <div className="grid md:grid-cols-2 gap-8 mb-8">
          <div>
            <h3 
              className="font-bold text-lg mb-4"
              style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: effectiveColorText }}
            >
              {page.business_name || page.title}
            </h3>
            {page.business_description && (
              <p style={{ color: effectiveColorSecondaryText }} className="mb-4">
                {page.business_description}
              </p>
            )}
          </div>
          <div className="space-y-2 text-sm" style={{ color: effectiveColorSecondaryText }}>
            {page.business_address && <p>{page.business_address}</p>}
            {page.business_email && <p>{page.business_email}</p>}
            {page.business_phone && <p>{page.business_phone}</p>}
            {page.business_website && (
              <a 
                href={page.business_website} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="hover:underline"
                style={{ color: effectiveColorLink }}
              >
                {page.business_website}
              </a>
            )}
          </div>
        </div>
        
        {/* Social Media Links */}
        {page.social_links && page.social_links.length > 0 && (
          <div className="flex justify-center gap-4 mb-8">
            {page.social_links.map((link: SocialLink, index: number) => {
              const icon = getSocialIcon(link.platform);
              if (!icon) return null;
              
              return (
                <a
                  key={index}
                  href={link.url.startsWith('http') ? link.url : `https://${link.url}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-full transition-colors hover:opacity-80"
                  style={{ 
                    backgroundColor: 'color-mix(in srgb, var(--color-primary) 15%, transparent)',
                    color: 'var(--color-primary)'
                  }}
                  aria-label={link.platform}
                >
                  {icon}
                </a>
              );
            })}
          </div>
        )}
        
        {/* Footer Links */}
        {page.footer_links && page.footer_links.length > 0 && (
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 mb-8">
            {page.footer_links.map((link: FooterLink, index: number) => {
              if (!link.label || !link.target) return null;
              
              if (link.type === "internal") {
                const handleClick = (e: React.MouseEvent) => {
                  if (isPreview && onPreviewNavigate) {
                    e.preventDefault();
                    onPreviewNavigate(link.target);
                  }
                };
                
                return (
                  <a
                    key={index}
                    href={`/${link.target}`}
                    onClick={handleClick}
                    className="text-sm hover:underline transition-colors"
                    style={{ color: effectiveColorSecondaryText }}
                  >
                    {link.label}
                  </a>
                );
              }
              
              return (
                <a
                  key={index}
                  href={link.target.startsWith('http') ? link.target : `https://${link.target}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm hover:underline transition-colors"
                  style={{ color: effectiveColorSecondaryText }}
                >
                  {link.label}
                </a>
              );
            })}
          </div>
        )}
        
        {/* Language Switcher (when position is footer) */}
        {languageSwitcher && (
          <div className="flex justify-center mb-8">
            {languageSwitcher}
          </div>
        )}
        
        <div
          className="flex flex-col md:flex-row justify-between items-center gap-4 pt-8 border-t text-sm"
          style={{
            borderColor: effectiveColorBorder,
            color: effectiveColorSecondaryText,
          }}
        >
          <p>© {new Date().getFullYear()} {page.business_name || page.title}</p>
          <a 
            href="https://socialdancecentral.com/" 
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            style={{ color: effectiveColorSecondaryText }}
          >
            <img 
              src="/branding/sdc-symbol.png" 
              alt="Social Dance Central" 
              className="h-5 w-5 opacity-60"
            />
            <span>Powered by Social Dance Central</span>
          </a>
          <CookieConsent
            effectiveColorPrimary={effectiveColorPrimary}
            effectiveColorFooterBg={effectiveColorFooterBg}
            effectiveColorBorder={effectiveColorBorder}
            effectiveColorText={effectiveColorText}
            effectiveColorSecondaryText={effectiveColorSecondaryText}
          />
        </div>
      </div>
    </footer>
  );
};
