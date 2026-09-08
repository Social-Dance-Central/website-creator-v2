/**
 * @file panel-list-context.ts
 * @description The context through which <PanelList> injects single-open state into its
 * <PanelGroup> children, kept in its own module so both components can import it without
 * tripping react-refresh's "only export components" rule.
 */

import { createContext } from "react";

export interface PanelGroupContextValue {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
}

export const PanelGroupContext = createContext<PanelGroupContextValue | null>(null);
