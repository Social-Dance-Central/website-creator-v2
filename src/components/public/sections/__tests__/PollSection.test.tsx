import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PollSection from "../PollSection";

const OPTIONS = [
  { id: "owly", label: "Owly" },
  { id: "yuki", label: "Yuki" },
];

describe("PollSection", () => {
  it("renders the question and its options", () => {
    render(
      <PollSection
        pollId="name-the-wise-one"
        question="Name the Wise One"
        options={OPTIONS}
        backend={null}
        accountsEnabled={false}
        isPreview
      />,
    );
    expect(screen.getByText("Name the Wise One")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Owly/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Yuki/ })).toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: /Owly/ })).toBeDisabled();
  });
});
