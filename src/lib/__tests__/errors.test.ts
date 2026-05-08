import { AppError, isAppError, getErrorMessage } from "@/lib/errors";

describe("AppError", () => {
  it("sets all properties correctly", () => {
    const err = new AppError("Not found", "NOT_FOUND", 404);
    expect(err.message).toBe("Not found");
    expect(err.code).toBe("NOT_FOUND");
    expect(err.statusCode).toBe(404);
    expect(err.isOperational).toBe(true);
    expect(err.name).toBe("AppError");
  });

  it("defaults statusCode to 500 and isOperational to true", () => {
    const err = new AppError("Oops", "GENERIC");
    expect(err.statusCode).toBe(500);
    expect(err.isOperational).toBe(true);
  });

  it("is an instance of Error", () => {
    expect(new AppError("x", "X")).toBeInstanceOf(Error);
  });
});

describe("isAppError", () => {
  it("returns true for AppError instances", () => {
    expect(isAppError(new AppError("x", "X"))).toBe(true);
  });

  it("returns false for plain Error", () => {
    expect(isAppError(new Error("x"))).toBe(false);
  });

  it("returns false for non-errors", () => {
    expect(isAppError("string")).toBe(false);
    expect(isAppError(null)).toBe(false);
  });
});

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
