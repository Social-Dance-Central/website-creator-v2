import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";

const { mockGetSession, mockSignInWithOtp } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockSignInWithOtp: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({
    auth: {
      getSession: mockGetSession,
      signInWithOtp: mockSignInWithOtp,
    },
  })),
}));

import SignIn from "@/pages/SignIn";

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("SignIn page — unauthenticated state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // No active session → stay on the sign-in form
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockSignInWithOtp.mockResolvedValue({ error: null });
  });

  it("renders the Owner Access heading", () => {
    const { getByText } = wrap(<SignIn />);
    expect(getByText(/owner access/i)).toBeTruthy();
  });

  it("renders the email input", () => {
    const { getByLabelText } = wrap(<SignIn />);
    expect(getByLabelText(/email/i)).toBeTruthy();
  });

  it("renders the Send Magic Link button", () => {
    const { getByRole } = wrap(<SignIn />);
    expect(getByRole("button", { name: /send magic link/i })).toBeTruthy();
  });

  it("renders the Back navigation button", () => {
    const { getByRole } = wrap(<SignIn />);
    expect(getByRole("button", { name: /back/i })).toBeTruthy();
  });

  it("email input accepts typed text", () => {
    const { getByLabelText } = wrap(<SignIn />);
    const input = getByLabelText(/email/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "test@example.com" } });
    expect(input.value).toBe("test@example.com");
  });
});

describe("SignIn page — email sent state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockSignInWithOtp.mockResolvedValue({ error: null });
  });

  it("shows the check-your-email view after form submission", async () => {
    const { getByLabelText, getByRole, findByText } = wrap(<SignIn />);
    const input = getByLabelText(/email/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "test@example.com" } });
    fireEvent.click(getByRole("button", { name: /send magic link/i }));
    // Wait for the async signInWithOtp to resolve and flip emailSent=true
    const heading = await findByText(/check your email/i);
    expect(heading).toBeTruthy();
  });

  it("shows the Use different email button after email is sent", async () => {
    const { getByLabelText, getByRole, findByRole } = wrap(<SignIn />);
    const input = getByLabelText(/email/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "test@example.com" } });
    fireEvent.click(getByRole("button", { name: /send magic link/i }));
    const btn = await findByRole("button", { name: /use different email/i });
    expect(btn).toBeTruthy();
  });
});
