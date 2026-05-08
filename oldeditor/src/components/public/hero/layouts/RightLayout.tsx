interface RightLayoutProps {
  heightClass: string;
  showMediaCard: boolean;
  hasMedia: boolean;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  textContentNodeRight: React.ReactNode;
  mediaNode: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
}

export const RightLayout = ({
  heightClass,
  showMediaCard,
  hasMedia,
  backgroundNode,
  heroLogoNode,
  textContentNodeRight,
  mediaNode,
  shadowNode,
  scrollNode,
}: RightLayoutProps) => {
  return (
    <section className={`relative ${heightClass} flex items-center pt-16 overflow-hidden`}>
      {backgroundNode}
      
      <div className="relative z-10 container mx-auto px-6">
        {heroLogoNode}
        {showMediaCard && hasMedia ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="order-2 lg:order-1">
              {mediaNode}
            </div>
            <div className="order-1 lg:order-2">
              {textContentNodeRight}
            </div>
          </div>
        ) : (
          <div className="max-w-2xl ml-auto">
            {textContentNodeRight}
          </div>
        )}
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
};
