import { Page } from "@/types/page";

interface MinimalLayoutProps {
  page: Page;
  heightClass: string;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  minimalBackgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  ctaNodeCentered: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  /** Whether to visually show title (content remains in DOM for SEO) */
  showTitle?: boolean;
  /** Whether to visually show tagline (content remains in DOM for SEO) */
  showTagline?: boolean;
}

export const MinimalLayout = ({
  page,
  heightClass,
  animationClass,
  animationSpeedClass,
  fontHeading,
  minimalBackgroundNode,
  heroLogoNode,
  ctaNodeCentered,
  shadowNode,
  scrollNode,
  showTitle = true,
  showTagline = true,
}: MinimalLayoutProps) => {
  return (
    <section className={`relative ${heightClass} flex items-center pt-16 overflow-hidden`}>
      {minimalBackgroundNode}
      
      <div className="relative z-10 container mx-auto px-6 text-center">
        {heroLogoNode}
        {page.title && (
          <h1
            className={`text-4xl md:text-6xl font-bold text-white mb-6 ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
            style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif` }}
          >
            {page.title}
          </h1>
        )}
        
        {page.tagline && (
          <p 
            className={`text-lg md:text-xl text-white/80 mb-10 max-w-xl mx-auto ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
            style={{ animationDelay: "0.2s" }}
          >
            {page.tagline}
          </p>
        )}
        
        {ctaNodeCentered}
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
};
