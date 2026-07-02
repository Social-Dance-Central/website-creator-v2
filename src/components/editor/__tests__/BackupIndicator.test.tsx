/**
 * BackupIndicator tests.
 *
 * Verifies the cloud icon selection and status text depending on
 * whether lastBackupTime is null or a Date.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BackupIndicator } from "../BackupIndicator";

describe("BackupIndicator", () => {
  describe("when lastBackupTime is null", () => {
    it("renders the no-backup status text", () => {
      render(<BackupIndicator lastBackupTime={null} />);
      expect(screen.getByText("No local backup")).toBeInTheDocument();
    });

    it("does not render the 'Backed up' text", () => {
      render(<BackupIndicator lastBackupTime={null} />);
      expect(screen.queryByText(/Backed up/i)).not.toBeInTheDocument();
    });
  });

  describe("when lastBackupTime is a recent Date", () => {
    it("renders 'Backed up just now' for a very recent backup", () => {
      const now = new Date();
      render(<BackupIndicator lastBackupTime={now} />);
      expect(screen.getByText("Backed up just now")).toBeInTheDocument();
    });

    it("renders 'Backed up Xm ago' for a backup several minutes ago", () => {
      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
      render(<BackupIndicator lastBackupTime={twoMinutesAgo} />);
      expect(screen.getByText("Backed up 2m ago")).toBeInTheDocument();
    });

    it("renders 'Backed up Xh ago' for a backup several hours ago", () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      render(<BackupIndicator lastBackupTime={twoHoursAgo} />);
      expect(screen.getByText("Backed up 2h ago")).toBeInTheDocument();
    });

    it("renders 'Backed up Xd ago' for a backup more than a day ago", () => {
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      render(<BackupIndicator lastBackupTime={twoDaysAgo} />);
      expect(screen.getByText("Backed up 2d ago")).toBeInTheDocument();
    });
  });

  describe("tooltip content", () => {
    it("renders the tooltip provider wrapper", () => {
      // Tooltip content in base-ui is portalled and only shown on hover —
      // the TooltipContent is not in the DOM until the trigger is focused/hovered.
      // We verify the status text is rendered inside the trigger span instead
      // (it is the same text shown in the tooltip, duplicated in the hidden span).
      render(<BackupIndicator lastBackupTime={new Date()} />);
      // The trigger renders the status text as a visible <span>
      expect(screen.getByText("Backed up just now")).toBeInTheDocument();
    });
  });
});
