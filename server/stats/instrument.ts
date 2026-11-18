// Preload with node --import before loading the stats entrypoint's ESM graph.
import { initSentry } from "../shared/sentry.js";

initSentry("stats");
