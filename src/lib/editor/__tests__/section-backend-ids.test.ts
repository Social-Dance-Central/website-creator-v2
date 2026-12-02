import { describe, expect, it } from "vitest";
import {
  backendIdsInUse,
  duplicateBackendIds,
  randomId,
  uniqueSlugId,
  withUniqueBackendIds,
} from "../section-backend-ids";

const poll = (id: string, pollId: string, label = id) => ({ id, type: "poll", label, content: { poll_id: pollId } });
const survey = (id: string, surveyId: string, label = id) => ({ id, type: "survey", label, content: { survey_id: surveyId } });

describe("uniqueSlugId", () => {
  it("slugs the text and numbers it past the taken ids", () => {
    expect(uniqueSlugId("Name the Mascót!", [], "poll")).toBe("name-the-mascot");
    expect(uniqueSlugId("Name the mascot", ["name-the-mascot"], "poll")).toBe("name-the-mascot-2");
    expect(uniqueSlugId("Name the mascot", ["name-the-mascot", "name-the-mascot-2"], "poll")).toBe("name-the-mascot-3");
  });

  it("falls back to a random id when the text has no slug", () => {
    expect(uniqueSlugId("¿¡!?", [], "survey")).toMatch(/^survey-[a-z0-9]{6}$/);
    expect(randomId("opt")).toMatch(/^opt-[a-z0-9]{6}$/);
  });

  it("caps the slug length without a trailing dash", () => {
    expect(uniqueSlugId("abc def", [], "q", 4)).toBe("abc");
  });
});

describe("backendIdsInUse", () => {
  it("lists the trimmed ids of the other sections of that type", () => {
    const sections = [poll("a", " mascot "), poll("b", "house"), survey("c", "mascot"), poll("d", "")];
    expect(backendIdsInUse(sections, "poll")).toEqual(["mascot", "house"]);
    expect(backendIdsInUse(sections, "poll", "a")).toEqual(["house"]);
    expect(backendIdsInUse(sections, "survey")).toEqual(["mascot"]);
    expect(backendIdsInUse(undefined, "poll")).toEqual([]);
  });
});

describe("withUniqueBackendIds", () => {
  it("gives a copy whose id the page already uses a fresh id, leaving the rest as they are", () => {
    const existing = [poll("a", "mascot"), survey("b", "feedback")];
    const incoming = [poll("a2", "mascot"), poll("c", "new-one"), survey("b2", "feedback"), { id: "x", type: "about", content: {} }];
    const out = withUniqueBackendIds(incoming, existing);
    expect(out[0]!.content).toEqual({ poll_id: expect.stringMatching(/^mascot-[a-z0-9]{6}$/) as unknown });
    expect(out[1]).toBe(incoming[1]);
    expect(out[2]!.content).toEqual({ survey_id: expect.stringMatching(/^feedback-[a-z0-9]{6}$/) as unknown });
    expect(out[3]).toBe(incoming[3]);
    // The input is not mutated.
    expect(incoming[0]!.content).toEqual({ poll_id: "mascot" });
  });

  it("de-duplicates inside the incoming sections too (the first keeps its id)", () => {
    const out = withUniqueBackendIds([poll("a", "q1"), poll("b", "q1"), poll("c", "q1")], []);
    const ids = out.map((s) => (s.content as { poll_id: string }).poll_id);
    expect(ids[0]).toBe("q1");
    expect(new Set(ids).size).toBe(3);
  });

  it("does not treat a poll and a survey with the same id as a clash (separate backend tables)", () => {
    const incoming = [survey("s", "mascot")];
    expect(withUniqueBackendIds(incoming, [poll("p", "mascot")])[0]).toBe(incoming[0]);
  });
});

describe("duplicateBackendIds", () => {
  it("names every section that shares an id, in page order", () => {
    const sections = [poll("a", "q1", "Question 1"), poll("b", "q2"), poll("c", "q1", "Question 1 (copy)"), survey("d", "q1")];
    expect(duplicateBackendIds(sections, "poll")).toEqual([{ id: "q1", labels: ["Question 1", "Question 1 (copy)"] }]);
    expect(duplicateBackendIds(sections, "survey")).toEqual([]);
  });
});
