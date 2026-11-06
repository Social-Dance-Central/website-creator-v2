/**
 * @file dialog-close-label.ts
 * @description The default accessible name of `DialogContent`'s close button (ui/dialog.tsx),
 * as a context of its own so PublicLanguageProvider can set it in the page language without
 * importing the dialog (and Base UI's Dialog) into every page's startup bundle. Without a
 * provider it is "Close".
 */
import { createContext } from "react";

export const DialogCloseLabelContext = createContext("Close");

export const DialogCloseLabelProvider = DialogCloseLabelContext.Provider;
