import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Collaborator } from "@/lib/supabase/queries";

// --- Mocks ------------------------------------------------------------------
vi.mock("@/lib/supabase/queries", () => ({
  listCollaborators: vi.fn(),
  addCollaborator: vi.fn(),
  removeCollaborator: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { listCollaborators, addCollaborator } from "@/lib/supabase/queries";
import { toast } from "sonner";
import { CollaboratorsDialog } from "../CollaboratorsDialog";

const listCollaboratorsMock = vi.mocked(listCollaborators);
const addCollaboratorMock = vi.mocked(addCollaborator);
const toastSuccess = vi.mocked(toast.success);
const toastError = vi.mocked(toast.error);

function setup() {
  const onOpenChange = vi.fn();
  render(
    <CollaboratorsDialog pageId="page-1" open onOpenChange={onOpenChange} />,
  );
  return { onOpenChange };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CollaboratorsDialog", () => {
  it("shows the empty state when there are no collaborators", async () => {
    listCollaboratorsMock.mockResolvedValueOnce([]);
    setup();
    expect(await screen.findByText("No collaborators yet.")).toBeInTheDocument();
    expect(listCollaboratorsMock).toHaveBeenCalledWith("page-1");
  });

  it("renders collaborator rows with role label and active hint", async () => {
    const rows: Collaborator[] = [
      {
        id: "c1",
        user_id: "u1",
        role: "editor",
        invited_email: "friend@example.com",
        accepted_at: "2024-01-01T00:00:00Z",
        invited_at: "2024-01-01T00:00:00Z",
      },
    ];
    listCollaboratorsMock.mockResolvedValueOnce(rows);
    setup();
    expect(await screen.findByText("friend@example.com")).toBeInTheDocument();
    expect(screen.getByText("Editor")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("rejects an invalid email without calling addCollaborator", async () => {
    const user = userEvent.setup();
    listCollaboratorsMock.mockResolvedValueOnce([]);
    setup();
    await screen.findByText("No collaborators yet.");

    await user.type(screen.getByLabelText("Collaborator email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: /Add/ }));

    expect(toastError).toHaveBeenCalledWith("Enter a valid email");
    expect(addCollaboratorMock).not.toHaveBeenCalled();
  });

  it("adds a collaborator and shows a success toast on status ok", async () => {
    const user = userEvent.setup();
    listCollaboratorsMock.mockResolvedValue([]);
    addCollaboratorMock.mockResolvedValueOnce({ status: "ok", user_id: "u2", role: "editor" });
    setup();
    await screen.findByText("No collaborators yet.");

    await user.type(screen.getByLabelText("Collaborator email"), "new@example.com");
    await user.click(screen.getByRole("button", { name: /Add/ }));

    await waitFor(() => {
      expect(addCollaboratorMock).toHaveBeenCalledWith("page-1", "new@example.com", "editor");
    });
    expect(toastSuccess).toHaveBeenCalledWith("Added new@example.com as Editor");
  });

  it("surfaces the user_not_found status as an error toast", async () => {
    const user = userEvent.setup();
    listCollaboratorsMock.mockResolvedValue([]);
    addCollaboratorMock.mockResolvedValueOnce({ status: "user_not_found" });
    setup();
    await screen.findByText("No collaborators yet.");

    await user.type(screen.getByLabelText("Collaborator email"), "ghost@example.com");
    await user.click(screen.getByRole("button", { name: /Add/ }));

    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith(
        "No account found for that email. Ask them to sign in once first, then add them.",
      );
    });
  });
});
