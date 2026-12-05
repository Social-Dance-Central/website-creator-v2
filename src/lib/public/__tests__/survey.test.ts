import { describe, expect, it } from "vitest";
import {
  isAnswered,
  isQuestionVisible,
  missingAnswers,
  readSurveyDefinition,
  scaleLabels,
  submittableAnswers,
  type SurveyAnswers,
} from "../survey";
import { npsScore, summarizeSurvey, surveyCsv } from "../survey-report";

const CONTENT = {
  steps: [
    {
      id: "about",
      title: "About you",
      questions: [
        { id: "first", type: "single", label: "First time?", required: true, options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] },
        {
          id: "heard",
          type: "multiple",
          label: "How did you hear?",
          max: 2,
          options: [{ id: "ig", label: "Instagram" }, { id: "friends", label: "Friends" }, { id: "other", label: "Other", other: true }],
        },
      ],
    },
    {
      id: "app",
      title: "App",
      questions: [
        { id: "used", type: "single", label: "Used the app?", required: true, options: [{ id: "reg", label: "Yes, regularly" }, { id: "no", label: "No" }] },
        {
          id: "features",
          type: "matrix",
          label: "App features",
          required: true,
          allow_na: true,
          items: [{ id: "profile", label: "Profile" }, { id: "points", label: "Points" }],
          show_if: { question: "used", any_of: ["reg"] },
        },
        { id: "issues", type: "single", label: "Issues?", required: true, options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }], show_if: { question: "used", any_of: ["reg"] } },
        { id: "describe", type: "text", label: "Describe the issues", show_if: { question: "issues", any_of: ["yes"] } },
        { id: "overall", type: "rating", label: "Overall", required: true, scale: "quality" },
        { id: "nps", type: "nps", label: "Recommend?", required: true },
      ],
    },
    { title: "no id — dropped", questions: [] },
  ],
};

const def = readSurveyDefinition(CONTENT);
const q = (id: string) => def.steps.flatMap((s) => s.questions).find((x) => x.id === id)!;

describe("readSurveyDefinition", () => {
  it("keeps steps and questions with ids and normalizes their fields", () => {
    expect(def.steps.map((s) => s.id)).toEqual(["about", "app"]);
    expect(q("heard").max).toBe(2);
    expect(q("heard").options[2]).toEqual({ id: "other", label: "Other", other: true });
    expect(q("features").allowNa).toBe(true);
    expect(q("features").showIf).toEqual({ question: "used", anyOf: ["reg"] });
    expect(q("heard").required).toBe(false);
  });

  it("reads a maximum with JavaScript Number() (app_survey_max in supabase-app mirrors these cases)", () => {
    const maxOf = (max: unknown) =>
      readSurveyDefinition({ steps: [{ id: "s", questions: [{ id: "m", type: "multiple", max }] }] }).steps[0]?.questions[0]?.max;
    expect(maxOf("2e0")).toBe(2);
    expect(maxOf("0x2")).toBe(2);
    expect(maxOf("0o3")).toBe(3);
    expect(maxOf("0b10")).toBe(2);
    expect(maxOf("\u00a02.5\t")).toBe(3);
    expect(maxOf(2.5)).toBe(3);
    expect(maxOf(true)).toBe(1);
    expect(maxOf(["2"])).toBe(2);
    expect(maxOf([true])).toBeUndefined();
    expect(maxOf("")).toBeUndefined();
    expect(maxOf("-2")).toBeUndefined();
    expect(maxOf("1e400")).toBeUndefined();
    expect(maxOf("Infinity")).toBeUndefined();
    expect(maxOf("+0x2")).toBeUndefined();
    expect(maxOf(null)).toBeUndefined();
  });

  it("tolerates junk", () => {
    expect(readSurveyDefinition(null)).toEqual({ steps: [] });
    expect(readSurveyDefinition({ steps: [{ id: "s", questions: [{ label: "no id" }, 3] }] }).steps[0]?.questions).toEqual([]);
  });
});

describe("conditions and validation", () => {
  it("hides a conditional question until its trigger is picked, transitively", () => {
    const none: SurveyAnswers = {};
    expect(isQuestionVisible(def, q("features"), none)).toBe(false);
    expect(isQuestionVisible(def, q("features"), { used: "reg" })).toBe(true);
    // "describe" needs issues=yes AND issues itself visible (used=reg).
    expect(isQuestionVisible(def, q("describe"), { used: "no", issues: "yes" })).toBe(false);
    expect(isQuestionVisible(def, q("describe"), { used: "reg", issues: "yes" })).toBe(true);
  });

  it("requires only visible required questions; N/A counts; every matrix row must be rated", () => {
    const app = def.steps[1]!;
    expect(missingAnswers(def, app, { used: "no", overall: 4, nps: 9 })).toEqual([]);
    expect(missingAnswers(def, app, { used: "reg", overall: 4, nps: 9 })).toEqual(["features", "issues"]);
    expect(isAnswered(q("features"), { features: { profile: 5 } })).toBe(false);
    expect(isAnswered(q("features"), { features: { profile: 5, points: "na" } })).toBe(true);
    expect(isAnswered(q("overall"), { overall: "na" })).toBe(false); // no N/A offered
    expect(isAnswered(q("nps"), { nps: 0 })).toBe(true);
    expect(isAnswered(q("nps"), { nps: 11 })).toBe(false);
  });

  it("submits only visible, valid answers (hidden ones and stray Other text dropped)", () => {
    const answers: SurveyAnswers = {
      first: "yes",
      heard: ["ig", "friends", "other"],
      heard__other: "  a poster ",
      used: "no",
      features: { profile: 4 },
      issues: "yes",
      describe: "crash",
      overall: 5,
      nps: 10,
      junk: "x",
    };
    expect(submittableAnswers(def, answers)).toEqual({ first: "yes", heard: ["ig", "friends"], used: "no", overall: 5, nps: 10 });
    expect(submittableAnswers(def, { heard: ["other"], heard__other: " a poster " })).toEqual({ heard: ["other"], heard__other: "a poster" });
  });

  it("sends only the first of two questions with one id, as the server checks only that one", () => {
    const dup = readSurveyDefinition({ steps: [{ id: "s", questions: [
      { id: "twice", type: "rating" },
      { id: "twice", type: "text" },
    ] }] });
    expect(submittableAnswers(dup, { twice: "free words" })).toEqual({});
    expect(submittableAnswers(dup, { twice: 4 })).toEqual({ twice: 4 });
  });

  it("never sends an Other text at the key of a real question, whichever comes first", () => {
    const visit = { id: "visit", type: "single", options: [{ id: "x", label: "X", other: true }] };
    const twin = { id: "visit__other", type: "rating" };
    for (const questions of [[visit, twin], [twin, visit]]) {
      const collide = readSurveyDefinition({ steps: [{ id: "s", questions }] });
      expect(submittableAnswers(collide, { visit: "x", visit__other: "free words" })).toEqual({ visit: "x" });
      expect(submittableAnswers(collide, { visit: "x", visit__other: 4 })).toEqual({ visit: "x", visit__other: 4 });
    }
  });
});

describe("report", () => {
  const responses: SurveyAnswers[] = [
    { first: "yes", heard: ["ig", "other"], heard__other: 'Flyer, "big"', used: "reg", features: { profile: 5, points: "na" }, issues: "no", overall: 5, nps: 10 },
    { first: "no", heard: ["ig"], used: "reg", features: { profile: 3, points: 4 }, issues: "yes", describe: "Line one\nline two", overall: 3, nps: 6 },
    { first: "no", used: "no", overall: 4, nps: 9 },
  ];

  it("computes NPS as % promoters minus % detractors", () => {
    expect(npsScore([10, 9, 8, 6])).toBe(25);
    expect(npsScore([])).toBeNull();
  });

  it("summarizes choices, N/A-free averages and NPS", () => {
    const byId = new Map(summarizeSurvey(def, responses).map((s) => [s.question.id, s]));
    expect(byId.get("first")?.choices).toEqual([{ id: "yes", label: "Yes", count: 1 }, { id: "no", label: "No", count: 2 }]);
    expect(byId.get("overall")?.rating?.average).toBe(4);
    const features = byId.get("features")?.items;
    expect(features?.[0]?.stats.average).toBe(4);
    expect(features?.[1]?.stats).toMatchObject({ count: 1, na: 1, average: 4 });
    expect(byId.get("nps")?.nps).toBe(33);
    expect(byId.get("describe")?.answered).toBe(1);
  });

  it("exports one column per question and matrix row, labels for choices, N/A kept", () => {
    const csv = surveyCsv(def, responses);
    expect(csv.startsWith("﻿")).toBe(true);
    const [header, first] = csv.slice(1).split("\r\n");
    expect(header).toBe(
      "First time?,How did you hear?,How did you hear? (other),Used the app?,App features — Profile,App features — Points,Issues?,Describe the issues,Overall,Recommend?",
    );
    expect(first).toBe('Yes,Instagram; Other,"Flyer, ""big""","Yes, regularly",5,N/A,No,,5,10');
    expect(csv).toContain('"Line one\nline two"');
  });

  it("neutralises spreadsheet formulas typed into free-text answers (CSV injection)", () => {
    const csv = surveyCsv(def, [
      { first: "yes", heard: ["other"], heard__other: '=HYPERLINK("https://evil.example","x")', issues: "yes", describe: "@SUM(1+1)" },
      { first: "no", issues: "yes", describe: "+cmd|' /C calc'!A0" },
    ]);
    const [, first, second] = csv.slice(1).split("\r\n");
    expect(first).toContain(`"'=HYPERLINK(""https://evil.example"",""x"")"`);
    expect(first).toContain("'@SUM(1+1)");
    expect(second).toContain("'+cmd|' /C calc'!A0");
    // No cell of the file starts with a formula character.
    for (const line of csv.slice(1).split("\r\n")) {
      for (const cell of line.split(",")) expect(cell.replace(/^"/, "")).not.toMatch(/^[=+\-@]/);
    }
  });

  it("names the scale ends", () => {
    expect(scaleLabels(q("overall"))).toEqual(["Very poor", "Excellent"]);
    expect(scaleLabels(q("nps"))).toEqual(["Not at all likely", "Extremely likely"]);
    expect(scaleLabels(q("features"))).toEqual(["Very dissatisfied", "Very satisfied"]);
  });
});
