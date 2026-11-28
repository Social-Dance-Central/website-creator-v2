import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PollSection from "../PollSection";

const OPTIONS = [
  { id: "y2020", label: "2020" },
  { id: "y2019", label: "2019" },
];

describe("PollSection", () => {
  it("renders the question and its options", () => {
    render(
      <PollSection
        pollId="name-the-mascot"
        question="When did Annika and Lisa meet?"
        options={OPTIONS}
        backend={null}
        accountsEnabled={false}
        isPreview
      />,
    );
    expect(screen.getByText("When did Annika and Lisa meet?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2020" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2019" })).toBeInTheDocument();
  });

  it("never shows point values (the quiz must not reveal its answer)", () => {
    const { container } = render(
      <PollSection pollId="p" question="Q" options={OPTIONS} backend={null} accountsEnabled isPreview />,
    );
    expect(container.textContent).not.toMatch(/\+\d|pts|points/i);
  });

  it("renders nothing without options", () => {
    const { container } = render(
      <PollSection pollId="p" question="Q" options={[]} backend={null} accountsEnabled isPreview />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("disables the options in a non-interactive preview", () => {
    render(
      <PollSection pollId="p" question="Q" options={OPTIONS} backend={null} accountsEnabled isPreview />,
    );
    expect(screen.getByRole("button", { name: "2020" })).toBeDisabled();
  });
});
