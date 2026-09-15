// Preload with node --import before loading the collab entrypoint's ESM graph.
// A first static import in index.ts runs too late to install ESM hooks.
import { initSentry } from "../shared/sentry.js";

initSentry("collab");
