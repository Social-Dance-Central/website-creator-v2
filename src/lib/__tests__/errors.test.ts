import { getErrorMessage } from "@/lib/errors";

describe("getErrorMessage", () => {
  it("extracts message from Error", () => {
    expect(getErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("returns string errors directly", () => {
    expect(getErrorMessage("something went wrong")).toBe("something went wrong");
  });

  it("returns fallback for unknown types", () => {
    expect(getErrorMessage(42)).toBe("An unexpected error occurred");
    expect(getErrorMessage(null)).toBe("An unexpected error occurred");
  });
});
