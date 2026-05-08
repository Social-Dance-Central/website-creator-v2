import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../card";

describe("Card", () => {
  it("renders Card with all parts", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Card Title</CardTitle>
          <CardDescription>Card description</CardDescription>
        </CardHeader>
        <CardContent>
          <p>Card body content</p>
        </CardContent>
        <CardFooter>
          <button>Action</button>
        </CardFooter>
      </Card>
    );

    expect(screen.getByText("Card Title")).toBeInTheDocument();
    expect(screen.getByText("Card description")).toBeInTheDocument();
    expect(screen.getByText("Card body content")).toBeInTheDocument();
    expect(screen.getByText("Action")).toBeInTheDocument();
  });

  it("renders Card with custom className", () => {
    const { container } = render(<Card className="my-card">Content</Card>);
    expect(container.firstChild).toHaveClass("my-card");
  });

  it("renders CardHeader with custom className", () => {
    render(<CardHeader className="my-header">Header</CardHeader>);
    expect(screen.getByText("Header").className).toContain("my-header");
  });

  it("renders CardTitle with custom className", () => {
    render(<CardTitle className="my-title">Title</CardTitle>);
    expect(screen.getByText("Title").className).toContain("my-title");
  });

  it("renders CardDescription with custom className", () => {
    render(<CardDescription className="my-desc">Desc</CardDescription>);
    expect(screen.getByText("Desc").className).toContain("my-desc");
  });

  it("renders CardContent with custom className", () => {
    render(<CardContent className="my-content">Content</CardContent>);
    expect(screen.getByText("Content").className).toContain("my-content");
  });

  it("renders CardFooter with custom className", () => {
    render(<CardFooter className="my-footer">Footer</CardFooter>);
    expect(screen.getByText("Footer").className).toContain("my-footer");
  });
});
