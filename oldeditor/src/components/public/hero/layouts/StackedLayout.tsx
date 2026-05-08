import { Page } from "@/types/page";

interface StackedLayoutProps {
  page: Page;
  heightClass: string;
  showMediaCard: boolean;
  hasMedia: boolean;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  effectiveHeroImage: string;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  infoNodeCentered: React.ReactNode;
  ctaNodeCentered: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  /** Whether to visually show title (content remains in DOM for SEO) */
  showTitle?: boolean;
  /** Whether to visually show tagline (content remains in DOM for SEO) */
  showTagline?: boolean;
}

export const StackedLayout = ({
  page,
  heightClass,
  showMediaCard,
  hasMedia,
  animationClass,
  animationSpeedClass,
  fontHeading,
  effectiveHeroImage,
  backgroundNode,
  heroLogoNode,
  infoNodeCentered,
  ctaNodeCentered,
  shadowNode,
  scrollNode,
  showTitle = true,
  showTagline = true,
}: StackedLayoutProps) => {
  return (
    <section className={`relative ${heightClass} flex items-center pt-16 overflow-hidden`}>
      {backgroundNode}
      
      <div className="relative z-10 container mx-auto px-6">
        <div className="flex flex-col items-center gap-10 max-w-4xl mx-auto">
          {/* Media at top (only if enabled) */}
          {showMediaCard && hasMedia && (
            <div 
              className={`w-full max-w-2xl ${animationClass} ${animationSpeedClass}`}
            >
              <div className="relative rounded-2xl overflow-hidden shadow-2xl aspect-video">
                {page.hero_background_type === "video" && page.hero_video ? (
                  <video
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  >
                    <source src={page.hero_video} type="video/mp4" />
                  </video>
                ) : effectiveHeroImage ? (
                  <img 
                    src={effectiveHeroImage} 
                    alt={page.title || "Hero"} 
                    className="w-full h-full object-cover"
                  />
                ) : null}
              </div>
            </div>
          )}
          
          {/* Text content */}
          <div className="text-center">
            {heroLogoNode}
            {page.title && (
              <h1
                className={`text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-6 drop-shadow-lg ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
                style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, animationDelay: showMediaCard ? "0.1s" : "0s" }}
              >
                {page.title}
              </h1>
            )}
            
            {page.tagline && (
              <p 
                className={`text-lg md:text-xl text-white/90 mb-8 max-w-xl mx-auto drop-shadow-md ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
                style={{ animationDelay: "0.2s" }}
              >
                {page.tagline}
              </p>
            )}
            
            {infoNodeCentered}
            {ctaNodeCentered}
          </div>
        </div>
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
};
