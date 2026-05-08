import { Page } from "@/types/page";

interface CenteredLayoutProps {
  page: Page;
  heightClass: string;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  infoNodeCentered: React.ReactNode;
  ctaNodeCentered: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  languageSwitcherNode?: React.ReactNode;
  /** Whether to visually show title (content remains in DOM for SEO) */
  showTitle?: boolean;
  /** Whether to visually show tagline (content remains in DOM for SEO) */
  showTagline?: boolean;
}

export const CenteredLayout = ({
  page,
  heightClass,
  animationClass,
  animationSpeedClass,
  fontHeading,
  backgroundNode,
  heroLogoNode,
  infoNodeCentered,
  ctaNodeCentered,
  shadowNode,
  scrollNode,
  languageSwitcherNode,
  showTitle = true,
  showTagline = true,
}: CenteredLayoutProps) => {
  return (
    <section className={`relative ${heightClass} flex items-center justify-center pt-16 overflow-hidden`}>
      {backgroundNode}
      
      <div className="relative z-10 container mx-auto px-6 text-center">
        {heroLogoNode}
        {page.title && (
          <h1
            className={`text-5xl md:text-7xl font-bold text-white mb-6 drop-shadow-lg ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
            style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif` }}
          >
            {page.title}
          </h1>
        )}
        
        {page.tagline && (
          <p 
            className={`text-xl md:text-2xl text-white/90 mb-8 max-w-2xl mx-auto drop-shadow-md ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
            style={{ animationDelay: "0.2s" }}
          >
            {page.tagline}
          </p>
        )}
        
        {infoNodeCentered}
        {ctaNodeCentered}
        
        {/* Language Switcher (when position is hero) */}
        {languageSwitcherNode && (
          <div className="mt-6">
            {languageSwitcherNode}
          </div>
        )}
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
};
