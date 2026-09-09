// Side-effect module: initialize Sentry BEFORE anything else in the web service.
// `server/web/index.ts` imports this as its first statement so @sentry/node v9
// can auto-instrument express/http (which are imported afterwards).
import { initSentry } from "../shared/sentry.js";

initSentry("web");
