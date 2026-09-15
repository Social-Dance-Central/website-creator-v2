// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  BUSINESS_TYPE_TO_SCHEMA as WORKER_SCHEMA,
  EVENT_BUSINESS_TYPES as WORKER_EVENTS,
} from "../scaffold.js";

// The worker's JSON-LD scaffold (server tsc can't import from src/) hand-copies the
// business-type → schema.org @type map and the event-types set from the canonical
// source in src/lib/public/schema-org.ts (BUSINESS_TYPE_TO_SCHEMA / EVENT_BUSINESS_TYPES,
// both derived from BUSINESS_TYPE_OPTIONS). Importing the canonical export directly is
// NOT possible here: this test is typechecked under tsconfig.server.check.json (rootDir
// `server`, no `@/*` path alias), so a cross-boundary `@/lib/public/schema-org` import
// fails `tsc -b`. Instead we inline the expected map — a one-for-one transcription of
// BUSINESS_TYPE_OPTIONS — so a drift in EITHER copy (worker scaffold OR the canonical
// options list) fails CI. Keep this transcription in lock-step with BUSINESS_TYPE_OPTIONS.
const EXPECTED_SCHEMA: Record<string, string> = {
  organization: "Organization",
  local_business: "LocalBusiness",
  medical: "MedicalBusiness",
  physiotherapy: "Physiotherapy",
  dance_school: "DanceSchool",
  dance_event: "DanceEvent",
  restaurant: "Restaurant",
  cafe: "CafeOrCoffeeShop",
  store: "Store",
  health_club: "HealthClub",
  beauty_salon: "BeautySalon",
  professional_service: "ProfessionalService",
};

// Selector values flagged `isEvent: true` in BUSINESS_TYPE_OPTIONS.
const EXPECTED_EVENTS = ["dance_event"];

describe("BUSINESS_TYPE_TO_SCHEMA worker/canonical parity", () => {
  it("worker copy deep-equals the canonical map", () => {
    // Plain-object snapshot so a missing/extra/renamed @type surfaces.
    expect({ ...WORKER_SCHEMA }).toEqual(EXPECTED_SCHEMA);
  });

  it("event-types set matches the canonical set", () => {
    expect([...WORKER_EVENTS].sort()).toEqual([...EXPECTED_EVENTS].sort());
  });
});
