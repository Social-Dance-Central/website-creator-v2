import { Page } from "@/types/page";

interface LeftLayoutProps {
  page: Page;
  heightClass: string;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  infoNode: React.ReactNode;
  ctaNode: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  /** Whether to visually show title (content remains in DOM for SEO) */
  showTitle?: boolean;
  /** Whether to visually show tagline (content remains in DOM for SEO) */
  showTagline?: boolean;
}

export const LeftLayout = ({
  page,
  heightClass,
  animationClass,
  animationSpeedClass,
  fontHeading,
  backgroundNode,
  heroLogoNode,
  infoNode,
  ctaNode,
  shadowNode,
  scrollNode,
  showTitle = true,
  showTagline = true,
}: LeftLayoutProps) => {
  return (
    <section className={`relative ${heightClass} flex items-center pt-16 overflow-hidden`}>
      {backgroundNode}
      
      <div className="relative z-10 container mx-auto px-6">
        <div className="max-w-2xl">
          {heroLogoNode}
          {page.title && (
            <h1
              className={`text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-6 drop-shadow-lg ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
              style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif` }}
            >
              {page.title}
            </h1>
          )}
          
          {page.tagline && (
            <p 
              className={`text-lg md:text-xl text-white/90 mb-8 drop-shadow-md ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
              style={{ animationDelay: "0.2s" }}
            >
              {page.tagline}
            </p>
          )}
          
          {infoNode}
          {ctaNode}
        </div>
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
};
