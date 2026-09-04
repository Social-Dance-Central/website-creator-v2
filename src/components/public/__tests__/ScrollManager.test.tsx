import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { ScrollManager } from "@/components/public/ScrollManager";

function Nav() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => { void navigate("/about"); }}>go-about</button>
      <button onClick={() => { void navigate("/contact#section-x"); }}>go-hash</button>
      <button onClick={() => { void navigate("/about"); }}>go-about-2</button>
    </>
  );
}

describe("ScrollManager", () => {
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it("scrolls to the top when the pathname changes without a hash", () => {
    const { getByText } = render(
      <MemoryRouter initialEntries={["/"]}>
        <ScrollManager />
        <Nav />
      </MemoryRouter>,
    );
    scrollTo.mockClear(); // ignore the initial mount
    fireEvent.click(getByText("go-about"));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "instant" });
  });

  it("does not reset scroll when navigating to a hash target (deep link)", () => {
    const { getByText } = render(
      <MemoryRouter initialEntries={["/"]}>
        <ScrollManager />
        <Nav />
      </MemoryRouter>,
    );
    scrollTo.mockClear();
    fireEvent.click(getByText("go-hash"));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
