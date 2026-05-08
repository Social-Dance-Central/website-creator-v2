import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Alert, AlertTitle, AlertDescription } from "../alert";

describe("Alert", () => {
  it("renders default alert", () => {
    render(
      <Alert>
        <AlertTitle>Default Alert</AlertTitle>
        <AlertDescription>This is a default alert</AlertDescription>
      </Alert>
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Default Alert")).toBeInTheDocument();
    expect(screen.getByText("This is a default alert")).toBeInTheDocument();
  });

  it("renders destructive alert variant", () => {
    render(
      <Alert variant="destructive">
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>Something went wrong</AlertDescription>
      </Alert>
    );

    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(alert.className).toContain("destructive");
  });

  it("renders alert with custom className", () => {
    render(
      <Alert className="custom-alert">
        <AlertTitle>Custom</AlertTitle>
      </Alert>
    );

    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("custom-alert");
  });

  it("renders AlertTitle with custom className", () => {
    render(<AlertTitle className="custom-title">Title</AlertTitle>);
    expect(screen.getByText("Title").className).toContain("custom-title");
  });

  it("renders AlertDescription with custom className", () => {
    render(<AlertDescription className="custom-desc">Description</AlertDescription>);
    expect(screen.getByText("Description").className).toContain("custom-desc");
  });
});
