// Side-effect module: initialize Sentry BEFORE anything else in the worker.
// `server/worker/index.ts` imports this as its first statement so @sentry/node
// v9 can auto-instrument node:http and the job machinery imported afterwards.
import { initSentry } from "../shared/sentry.js";

initSentry("worker");
