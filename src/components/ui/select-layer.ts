/**
 * @file select-layer.ts
 * @description The default stacking class (a z-index utility) of every `SelectContent`
 * (ui/select.tsx) below the provider that passes no `layerClassName`; without a provider the
 * vendored `z-50` applies. A context of its own so PageChrome can provide the public layer
 * (`APP_Z.popup`) without importing the select (and Base UI's Select) into every page's
 * startup bundle.
 */
import { createContext } from "react";

export const SelectLayerContext = createContext<string | undefined>(undefined);

export const SelectLayerProvider = SelectLayerContext.Provider;
