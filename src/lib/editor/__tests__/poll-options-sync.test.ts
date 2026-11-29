import { describe, expect, it } from "vitest";
import { collectPollOptionSyncs } from "../poll-options-sync";

describe("collectPollOptionSyncs", () => {
  it("turns each poll section into a trusted-weight sync payload, with team bonuses and clamping", () => {
    const sections = [
      { type: "hero", content: { title: "Welcome" } },
      {
        type: "poll",
        content: {
          poll_id: "name-the-mascot",
          options: [
            { id: "y2020", label: "2020", points: 1, team_bonuses: [{ team: "Eledancers", points: 2 }, { team: "", points: 9 }] },
            { id: "y2019", label: "2019", points: 2000 }, // clamped to 1000
          ],
        },
      },
    ];
    expect(collectPollOptionSyncs(sections)).toEqual([
      {
        pollId: "name-the-mascot",
        kind: "choice",
        textPoints: 1,
        explanation: undefined,
        options: [
          { optionId: "y2020", points: 1, teamPoints: { Eledancers: 2 }, label: "2020" },
          { optionId: "y2019", points: 1000, teamPoints: {}, label: "2019" },
        ],
      },
    ]);
  });

  it("defaults missing points to 0 and drops options without a stored id", () => {
    const sections = [
      {
        type: "poll",
        content: {
          poll_id: "trivia",
          options: [
            { id: "y2020", label: "2020" }, // no points → 0
            { id: "", label: "half-filled" }, // no id → dropped
          ],
        },
      },
    ];
    expect(collectPollOptionSyncs(sections)).toEqual([
      { pollId: "trivia", kind: "choice", textPoints: 1, explanation: undefined, options: [{ optionId: "y2020", points: 0, teamPoints: {}, label: "2020" }] },
    ]);
  });

  it("carries a free-text question's points and explanation, with no options", () => {
    const sections = [{
      type: "poll",
      content: { poll_id: "feedback", answer_type: "text", text_points: 2, explanation: "  Thanks for sharing!  ", options: [{ id: "x", points: 5 }] },
    }];
    expect(collectPollOptionSyncs(sections)).toEqual([
      { pollId: "feedback", kind: "text", textPoints: 2, explanation: "Thanks for sharing!", options: [] },
    ]);
  });

  it("carries a vote's per-option team, with no points by default", () => {
    const sections = [{
      type: "poll",
      content: { poll_id: "choreo", answer_type: "vote", options: [{ id: "mischief", label: "Mischief", team: " Spinvokers " }, { id: "any", label: "Any" }] },
    }];
    expect(collectPollOptionSyncs(sections)).toEqual([{
      pollId: "choreo", kind: "vote", textPoints: 0, explanation: undefined,
      options: [
        { optionId: "mischief", points: 0, teamPoints: {}, label: "Mischief", team: "Spinvokers" },
        { optionId: "any", points: 0, teamPoints: {}, label: "Any" },
      ],
    }]);
  });

  it("skips poll sections without a stable poll_id (nothing to key weights on)", () => {
    expect(collectPollOptionSyncs([{ type: "poll", content: { options: [{ id: "a", points: 1 }] } }])).toEqual([]);
  });

  it("ignores non-poll sections and handles an undefined list", () => {
    expect(collectPollOptionSyncs(undefined)).toEqual([]);
    expect(collectPollOptionSyncs([{ type: "store", content: {} }])).toEqual([]);
  });
});
