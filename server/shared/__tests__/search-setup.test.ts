import { describe, expect, it } from "vitest";
import { languageName, queryKind, splitKeywords } from "../search-setup.js";

describe("the rules of search phrases", () => {
  it("reads a comma list, the brand rule and language names", () => {
    expect(splitKeywords(" a, ,b ,c ")).toEqual(["a", "b", "c"]);
    expect(splitKeywords(null)).toEqual([]);
    expect(queryKind("estudio ritmo valencia", "Estúdio Ritmo")).toBe("brand");
    expect(queryKind("salsa", "")).toBe("keyword");
    expect(languageName("es")).toBe("Spanish");
    expect(languageName("sv")).toBe("sv");
  });
});
