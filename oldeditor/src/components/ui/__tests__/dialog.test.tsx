import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "../dialog";

describe("Dialog", () => {
  it("renders trigger and opens dialog on click", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger>Open Dialog</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dialog Title</DialogTitle>
            <DialogDescription>Dialog description</DialogDescription>
          </DialogHeader>
          <div>Dialog body</div>
          <DialogFooter>
            <button>Submit</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );

    expect(screen.getByText("Open Dialog")).toBeInTheDocument();
    await user.click(screen.getByText("Open Dialog"));

    expect(screen.getByText("Dialog Title")).toBeInTheDocument();
    expect(screen.getByText("Dialog description")).toBeInTheDocument();
    expect(screen.getByText("Dialog body")).toBeInTheDocument();
    expect(screen.getByText("Submit")).toBeInTheDocument();
  });

  it("renders close button inside DialogContent", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger>Open</DialogTrigger>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <div>Content</div>
        </DialogContent>
      </Dialog>
    );

    await user.click(screen.getByText("Open"));
    // The close button has sr-only text "Close"
    expect(screen.getByText("Close")).toBeInTheDocument();
  });

  it("renders DialogHeader with className", () => {
    render(<DialogHeader className="test-header">Header</DialogHeader>);
    expect(screen.getByText("Header")).toBeInTheDocument();
  });

  it("renders DialogFooter with className", () => {
    render(<DialogFooter className="test-footer">Footer</DialogFooter>);
    expect(screen.getByText("Footer")).toBeInTheDocument();
  });

  it("renders DialogContent with custom className", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger>Open</DialogTrigger>
        <DialogContent className="my-dialog">
          <DialogTitle>Custom Dialog</DialogTitle>
        </DialogContent>
      </Dialog>
    );

    await user.click(screen.getByText("Open"));
    expect(screen.getByText("Custom Dialog")).toBeInTheDocument();
  });
});
