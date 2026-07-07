import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ButtonSection from "../ButtonSection";

describe("ButtonSection — default render", () => {
  it("renders a button with the default label", () => {
    const { getByText } = render(<ButtonSection />);
    expect(getByText("Click Here")).toBeTruthy();
  });

  it("renders an anchor element when buttonTarget is provided", () => {
    const { container } = render(
      <ButtonSection buttonType="url" buttonTarget="https://example.com" />,
    );
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toBe("https://example.com");
  });

  it("renders a plain button when buttonTarget is empty", () => {
    const { container } = render(
      <ButtonSection buttonType="url" buttonTarget="" />,
    );
    const button = container.querySelector("button");
    expect(button).not.toBeNull();
  });
});

describe("ButtonSection — alignment", () => {
  it("applies center alignment class by default", () => {
    const { container } = render(<ButtonSection />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-center");
  });

  it("applies left alignment class when buttonAlignment is left", () => {
    const { container } = render(<ButtonSection buttonAlignment="left" />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-start");
  });

  it("applies right alignment class when buttonAlignment is right", () => {
    const { container } = render(<ButtonSection buttonAlignment="right" />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-end");
  });

  it("defaults to center alignment for unknown alignment values", () => {
    const { container } = render(<ButtonSection buttonAlignment="unknown" />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-center");
  });
});

describe("ButtonSection — button types / icons", () => {
  it("renders ExternalLink icon for url type", () => {
    const { container } = render(
      <ButtonSection buttonType="url" buttonTarget="https://example.com" />,
    );
    // ExternalLink is an svg inside the anchor
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
  });

  it("renders MessageCircle icon for whatsapp type", () => {
    const { container } = render(
      <ButtonSection buttonType="whatsapp" buttonTarget="+5511999999999" />,
    );
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toContain("wa.me");
  });

  it("renders ArrowDown icon for scroll type", () => {
    const { container } = render(
      <ButtonSection buttonType="scroll" buttonTarget="#section-abc" />,
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
  });
});

describe("ButtonSection — button style variants", () => {
  it("applies primary style by default", () => {
    const { container } = render(
      <ButtonSection buttonTarget="https://example.com" />,
    );
    const a = container.querySelector("a");
    expect(a?.className).toContain("bg-primary");
  });

  it("applies outline style when buttonStyle is outline", () => {
    const { container } = render(
      <ButtonSection buttonTarget="https://example.com" buttonStyle="outline" />,
    );
    const a = container.querySelector("a");
    expect(a?.className).toContain("border");
  });

  it("applies secondary style when buttonStyle is secondary", () => {
    const { container } = render(
      <ButtonSection buttonTarget="https://example.com" buttonStyle="secondary" />,
    );
    const a = container.querySelector("a");
    expect(a?.className).toContain("bg-secondary");
  });
});

describe("ButtonSection — subtitle", () => {
  it("renders the subtitle when buttonSubtitle is provided", () => {
    const { getByText } = render(
      <ButtonSection buttonSubtitle="Get your ticket now!" />,
    );
    expect(getByText("Get your ticket now!")).toBeTruthy();
  });

  it("does not render a subtitle paragraph when buttonSubtitle is not provided", () => {
    const { container } = render(<ButtonSection />);
    const paras = container.querySelectorAll("p");
    expect(paras.length).toBe(0);
  });
});

describe("ButtonSection — custom label", () => {
  it("renders a custom button label", () => {
    const { getByText } = render(<ButtonSection buttonLabel="Buy Tickets" />);
    expect(getByText("Buy Tickets")).toBeTruthy();
  });
});
