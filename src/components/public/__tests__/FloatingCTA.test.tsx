/**
 * FloatingCTA, published render (no PreviewNav provider): the labelled button, and the icon
 * form, a round button showing the logo of the network it links to, which the label names
 * for screen readers.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FloatingCTA } from "@/components/public/FloatingCTA";

const WHATSAPP = { ctaType: "whatsapp", ctaTarget: "+34 600 000 000", primaryColor: "#0F766E" };

describe("FloatingCTA: labelled button", () => {
  it("shows the label and an arrow, and takes its name from the label", () => {
    const { container } = render(<FloatingCTA label="Chat with us" {...WHATSAPP} />);
    const link = screen.getByRole("link", { name: "Chat with us" });
    expect(link).toHaveAttribute("href", "https://wa.me/34600000000");
    expect(link).toHaveTextContent("Chat with us");
    expect(link).not.toHaveAttribute("aria-label");
    expect(link).not.toHaveAttribute("title");
    expect(container.querySelector("svg.lucide-arrow-right")).not.toBeNull();
  });

  it("keeps the label when the icon id has no logo", () => {
    render(<FloatingCTA label="Chat with us" icon="myspace" {...WHATSAPP} />);
    expect(screen.getByRole("link", { name: "Chat with us" })).toHaveTextContent("Chat with us");
  });
});

describe("FloatingCTA: icon form", () => {
  it("shows the network's logo alone, named by the label", () => {
    const { container } = render(<FloatingCTA label="Chat with us" icon="whatsapp" {...WHATSAPP} />);
    const link = screen.getByRole("link", { name: "Chat with us" });
    // Still the same real link.
    expect(link).toHaveAttribute("href", "https://wa.me/34600000000");
    expect(link).toHaveAttribute("target", "_blank");
    // No visible text and no arrow: the logo is the whole button.
    expect(link).toHaveTextContent("");
    expect(container.querySelector("svg.lucide-arrow-right")).toBeNull();
    expect(link.querySelectorAll("svg")).toHaveLength(1);
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // The label is the accessible name and the hover tooltip.
    expect(link).toHaveAttribute("aria-label", "Chat with us");
    expect(link).toHaveAttribute("title", "Chat with us");
  });

  it("is a round 56px button whose logo keeps its size inside the shared Button", () => {
    render(<FloatingCTA label="Chat with us" icon="whatsapp" {...WHATSAPP} />);
    const link = screen.getByRole("link", { name: "Chat with us" });
    expect(link).toHaveClass("size-14", "rounded-full");
    // The shared Button forces 16px on an svg with no `size-*` class.
    expect(link.querySelector("svg")).toHaveClass("size-7");
  });

  it("wears the same colours and attention animation as the labelled button", () => {
    const { rerender } = render(<FloatingCTA label="Chat with us" animationType="bounce" {...WHATSAPP} />);
    const labelled = screen.getByRole("link", { name: "Chat with us" });
    const labelledStyle = labelled.getAttribute("style");
    expect(labelled).toHaveClass("animate-bounce");

    rerender(<FloatingCTA label="Chat with us" animationType="bounce" icon="whatsapp" {...WHATSAPP} />);
    const round = screen.getByRole("link", { name: "Chat with us" });
    expect(round.getAttribute("style")).toBe(labelledStyle);
    expect(round).toHaveClass("animate-bounce");
  });

  it("names the icon in plain text when the label carries inline emphasis", () => {
    render(<FloatingCTA label="**Chat** with us" icon="whatsapp" {...WHATSAPP} />);
    expect(screen.getByRole("link", { name: "Chat with us" })).toHaveAttribute("title", "Chat with us");
  });

  it("stays a named button with its click handler when the link cannot be resolved", () => {
    const onCTAClick = vi.fn();
    render(<FloatingCTA label="Chat with us" icon="whatsapp" primaryColor="#0F766E" onCTAClick={onCTAClick} />);
    const button = screen.getByRole("button", { name: "Chat with us" });
    expect(button.querySelectorAll("svg")).toHaveLength(1);
    fireEvent.click(button);
    expect(onCTAClick).toHaveBeenCalledTimes(1);
  });
});
