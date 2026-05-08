import { createContext, useContext, useMemo, ReactNode } from "react";

export type PreviewSize = "desktop" | "mobile" | "tablet";

type PreviewViewport = {
  size: PreviewSize;
  width: number;
  isMobile: boolean;
  isTablet: boolean;
};

const PreviewViewportCtx = createContext<PreviewViewport | null>(null);

export function usePreviewViewport() {
  return useContext(PreviewViewportCtx);
}

export function PreviewViewportProvider({
  size,
  children,
}: {
  size: PreviewSize;
  children: ReactNode;
}) {
  const value = useMemo<PreviewViewport>(
    () => ({
      size,
      width: size === "mobile" ? 390 : size === "tablet" ? 820 : 1280,
      isMobile: size === "mobile",
      isTablet: size === "tablet",
    }),
    [size],
  );
  return (
    <PreviewViewportCtx.Provider value={value}>
      {children}
    </PreviewViewportCtx.Provider>
  );
}
