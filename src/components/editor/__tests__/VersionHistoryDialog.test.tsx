/**
 * VersionHistoryDialog — Phase 3 (B1) list rendering, restore call, and the
 * presence-gated confirm. The data hook is mocked so the test drives the UI only.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { useSnapshotsMock, invalidateMock } = vi.hoisted(() => ({
  useSnapshotsMock: vi.fn(),
  invalidateMock: vi.fn(),
}));

vi.mock("@/hooks/editor/use-snapshots", () => ({
  useSnapshots: useSnapshotsMock,
  useInvalidateSnapshots: () => invalidateMock,
}));

import { VersionHistoryDialog } from "../VersionHistoryDialog";

function setSnapshots(snapshots: unknown[], overrides: Record<string, unknown> = {}) {
  useSnapshotsMock.mockReturnValue({
    snapshots,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setSnapshots([
    { id: "s1", publishedAt: "2026-09-18T10:00:00Z", version: 5, createdAt: "2026-09-18T10:00:01Z" },
    { id: "s2", publishedAt: "2026-09-17T10:00:00Z", version: 4, createdAt: "2026-09-17T10:00:01Z" },
  ]);
});

describe("VersionHistoryDialog", () => {
  it("lists published versions when open", () => {
    render(
      <VersionHistoryDialog
        open
        onOpenChange={vi.fn()}
        pageId="p"
        presenceCount={0}
        onRestore={vi.fn().mockResolvedValue(true)}
        isRestoring={false}
      />,
    );

    expect(screen.getByText("Version 5")).toBeInTheDocument();
    expect(screen.getByText("Version 4")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Restore/ })).toHaveLength(2);
  });

  it("restores directly (no confirm) when editing alone", async () => {
    const user = userEvent.setup();
    const onRestore = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    render(
      <VersionHistoryDialog
        open
        onOpenChange={onOpenChange}
        pageId="p"
        presenceCount={0}
        onRestore={onRestore}
        isRestoring={false}
      />,
    );

    await user.click(screen.getAllByRole("button", { name: /Restore/ })[0]!);

    expect(onRestore).toHaveBeenCalledWith("s1");
    // On success the dialog closes and the list is invalidated.
    expect(invalidateMock).toHaveBeenCalledWith("p");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("presence-gates the restore behind a confirm when others are present", async () => {
    const user = userEvent.setup();
    const onRestore = vi.fn().mockResolvedValue(true);
    render(
      <VersionHistoryDialog
        open
        onOpenChange={vi.fn()}
        pageId="p"
        presenceCount={2}
        onRestore={onRestore}
        isRestoring={false}
      />,
    );

    await user.click(screen.getAllByRole("button", { name: /Restore/ })[0]!);
    // Not restored yet — a confirm appears first.
    expect(onRestore).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Restore this version?")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Restore" }));
    expect(onRestore).toHaveBeenCalledWith("s1");
  });

  it("shows an empty state when there are no versions", () => {
    setSnapshots([]);
    render(
      <VersionHistoryDialog
        open
        onOpenChange={vi.fn()}
        pageId="p"
        presenceCount={0}
        onRestore={vi.fn()}
        isRestoring={false}
      />,
    );
    expect(screen.getByText(/No published versions yet/)).toBeInTheDocument();
  });
});
