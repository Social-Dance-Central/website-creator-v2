import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
} from "../sheet";

describe("Sheet", () => {
  it("renders trigger and opens content on click", async () => {
    const user = userEvent.setup();
    render(
      <Sheet>
        <SheetTrigger>Open Sheet</SheetTrigger>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Sheet Title</SheetTitle>
            <SheetDescription>Sheet description text</SheetDescription>
          </SheetHeader>
          <div>Sheet body content</div>
          <SheetFooter>
            <button>Save</button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    );

    expect(screen.getByText("Open Sheet")).toBeInTheDocument();
    await user.click(screen.getByText("Open Sheet"));

    expect(screen.getByText("Sheet Title")).toBeInTheDocument();
    expect(screen.getByText("Sheet description text")).toBeInTheDocument();
    expect(screen.getByText("Sheet body content")).toBeInTheDocument();
    expect(screen.getByText("Save")).toBeInTheDocument();
  });

  it("renders SheetContent with left side", async () => {
    const user = userEvent.setup();
    render(
      <Sheet>
        <SheetTrigger>Open</SheetTrigger>
        <SheetContent side="left">
          <SheetTitle>Left Sheet</SheetTitle>
          <div>Left content</div>
        </SheetContent>
      </Sheet>
    );

    await user.click(screen.getByText("Open"));
    expect(screen.getByText("Left content")).toBeInTheDocument();
  });

  it("renders SheetContent with top side", async () => {
    const user = userEvent.setup();
    render(
      <Sheet>
        <SheetTrigger>Open</SheetTrigger>
        <SheetContent side="top">
          <SheetTitle>Top Sheet</SheetTitle>
          <div>Top content</div>
        </SheetContent>
      </Sheet>
    );

    await user.click(screen.getByText("Open"));
    expect(screen.getByText("Top content")).toBeInTheDocument();
  });

  it("renders SheetContent with bottom side", async () => {
    const user = userEvent.setup();
    render(
      <Sheet>
        <SheetTrigger>Open</SheetTrigger>
        <SheetContent side="bottom">
          <SheetTitle>Bottom Sheet</SheetTitle>
          <div>Bottom content</div>
        </SheetContent>
      </Sheet>
    );

    await user.click(screen.getByText("Open"));
    expect(screen.getByText("Bottom content")).toBeInTheDocument();
  });

  it("renders SheetHeader with custom className", () => {
    render(<SheetHeader className="custom-header">Header text</SheetHeader>);
    expect(screen.getByText("Header text")).toBeInTheDocument();
  });

  it("renders SheetFooter with custom className", () => {
    render(<SheetFooter className="custom-footer">Footer text</SheetFooter>);
    expect(screen.getByText("Footer text")).toBeInTheDocument();
  });

  it("renders Close button inside SheetContent", async () => {
    const user = userEvent.setup();
    render(
      <Sheet>
        <SheetTrigger>Open</SheetTrigger>
        <SheetContent>
          <SheetTitle>Test</SheetTitle>
          <div>Content</div>
        </SheetContent>
      </Sheet>
    );

    await user.click(screen.getByText("Open"));
    // The close button has sr-only text "Close"
    expect(screen.getByText("Close")).toBeInTheDocument();
  });
});
