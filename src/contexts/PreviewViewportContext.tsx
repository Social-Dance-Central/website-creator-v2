import React, { createContext, useContext, useMemo } from "react";

type ViewportSize = "desktop" | "tablet" | "mobile";

const VIEWPORT_WIDTHS: Record<ViewportSize, number> = {
  desktop: 1280,
  tablet: 820,
  mobile: 390,
};

interface PreviewViewportContextType {
  size: ViewportSize;
  width: number;
  isMobile: boolean;
  isTablet: boolean;
}

const PreviewViewportContext = createContext<PreviewViewportContextType | null>(null);

interface PreviewViewportProviderProps {
  children: React.ReactNode;
  size: ViewportSize;
}

export function PreviewViewportProvider({
  children,
  size,
}: PreviewViewportProviderProps): React.ReactElement {
  const value = useMemo<PreviewViewportContextType>(
    () => ({
      size,
      width: VIEWPORT_WIDTHS[size],
      isMobile: size === "mobile",
      isTablet: size === "tablet",
    }),
    [size],
  );

  return (
    <PreviewViewportContext.Provider value={value}>
      {children}
    </PreviewViewportContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreviewViewport(): PreviewViewportContextType {
  const context = useContext(PreviewViewportContext);
  if (!context) {
    throw new Error("usePreviewViewport must be used within a PreviewViewportProvider");
  }
  return context;
}
