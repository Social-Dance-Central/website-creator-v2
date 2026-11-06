/**
 * The account button tells assistive tech whether its sheet is open (`aria-expanded`), as the
 * notifications bell does (round-5 APP-CONSIST-20).
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { AccountButton } from "../AccountButton";

const renderButton = (open?: boolean) =>
  render(
    <PublicLanguageProvider value="en">
      <AccountButton account={null} onOpen={vi.fn()} open={open} />
    </PublicLanguageProvider>,
  );

describe("AccountButton", () => {
  it("is aria-expanded=false while its sheet is closed (and by default)", () => {
    renderButton();
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("is aria-expanded=true while its sheet is open", () => {
    renderButton(true);
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  });
});
