import { describe, expect, it } from "vitest";
import { collectSurveySyncs } from "../survey-sync";

describe("collectSurveySyncs", () => {
  it("collects every survey section with an id, defaulting to 1 point and open", () => {
    const steps = [{ id: "s1", questions: [] }];
    expect(collectSurveySyncs([
      { type: "survey", content: { survey_id: " bb26 ", title: " Feedback ", steps } },
      { type: "survey", content: { survey_id: "closed", points: 5000, open: false } },
      { type: "survey", content: { title: "no id" } },
      { type: "poll", content: { survey_id: "x" } },
    ])).toEqual([
      { surveyId: "bb26", title: "Feedback", points: 1, open: true, definition: { steps } },
      { surveyId: "closed", points: 1000, open: false, definition: { steps: [] } },
    ]);
  });

  it("handles a page without sections", () => {
    expect(collectSurveySyncs(undefined)).toEqual([]);
  });
});
