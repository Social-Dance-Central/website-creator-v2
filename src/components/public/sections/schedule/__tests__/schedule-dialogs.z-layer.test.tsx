/**
 * APP-CONSIST-1: the public modal dialogs built on `ui/dialog` (the schedule's
 * Session, Share and Tutorial dialogs, and the cookie preferences) sit on the app
 * z-scale's `dialog` layer, above the in-app banners and the announcements inbox,
 * instead of `ui/dialog`'s default `z-50` (under `APP_Z.inbox` 55 and
 * `APP_Z.banner` 58), where an in-app banner drew over an open session dialog.
 */
import { act, render } from "@testing-library/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { APP_Z } from "@/components/public/app-layers";
import { InAppBanners } from "@/components/public/notifications/InAppBanners";
import { CookieConsent } from "@/components/public/CookieConsent";
import { SessionDialog } from "../ScheduleSessionDialog";
import ShareScheduleDialog from "../ShareScheduleDialog";
import ScheduleTutorial from "../ScheduleTutorial";
import { toSchedule } from "@/lib/public/schedule";
import type { PublishedAnnouncement } from "@/lib/public/attendee-api";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday", date: "2026-11-28" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }],
  sessions: [{ id: "a", dayId: "sat", title: "Hear it", artists: "Jaden", start: "10:00", roomId: "r1", categoryId: "ws" }],
});
const session = schedule.sessions[0];

const announcement = {
  id: "a1",
  title: "Stage moved",
  body: "",
  kind: "urgent",
  url: null,
  publishAt: new Date().toISOString(),
} as unknown as PublishedAnnouncement;

const COOKIE_COLORS = {
  effectiveColorPrimary: "#4B36A0",
  effectiveColorFooterBg: "#111111",
  effectiveColorBorder: "#333333",
  effectiveColorText: "#ffffff",
  effectiveColorSecondaryText: "#cccccc",
  effectiveColorButtonText: "#ffffff",
};

/** The numeric z-index of a Tailwind `z-50` / `z-[60]` class on `el`. */
function zOf(el: Element | null): number {
  const m = /(?:^|\s)z-(?:\[(\d+)\]|(\d+))(?:\s|$)/.exec(el?.getAttribute("class") ?? "");
  if (!m) throw new Error(`no z class on ${el?.outerHTML.slice(0, 120) ?? "null"}`);
  return Number(m[1] ?? m[2]);
}

/** A themed root (as ScheduleSection portals into) with the in-app banners mounted. */
function ThemedRoot({ children }: { children: (container: HTMLElement) => ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => { setContainer(root.current); }, []);
  return (
    <div data-theme-root ref={root}>
      {container && children(container)}
      <InAppBanners
        reminders={[]}
        onDismissReminder={() => undefined}
        announcement={announcement}
        onOpenAnnouncement={() => undefined}
        onDismissAnnouncement={() => undefined}
      />
    </div>
  );
}

const DIALOGS: Record<string, (container: HTMLElement) => ReactNode> = {
  session: (container) =>
    session ? (
      <SessionDialog
        session={session}
        container={container}
        schedule={schedule}
        category={schedule.categories[0]}
        level={undefined}
        team={undefined}
        bookmarked={false}
        enableBookmarks
        onClose={() => undefined}
        onToggleBookmark={() => undefined}
      />
    ) : null,
  share: (container) => (
    <ShareScheduleDialog
      open
      onOpenChange={() => undefined}
      container={container}
      schedule={schedule}
      bookmarked={new Set(["a"])}
      sessionColor={() => "#4B36A0"}
      eyebrow="Fest"
    />
  ),
  tutorial: (container) => <ScheduleTutorial open onClose={() => undefined} container={container} inHeader={false} />,
};

describe("schedule dialogs on the app z-scale (APP-CONSIST-1)", () => {
  it("the dialog layer is above the banners and the inbox", () => {
    const n = (cls: string) => Number(/\d+/.exec(cls)?.[0]);
    expect(n(APP_Z.dialog)).toBeGreaterThan(n(APP_Z.banner));
    expect(n(APP_Z.dialog)).toBeGreaterThan(n(APP_Z.inbox));
  });

  for (const [name, dialog] of Object.entries(DIALOGS)) {
    it(`${name}: backdrop and popup use APP_Z.dialog and draw over an in-app banner`, async () => {
      render(<ThemedRoot>{dialog}</ThemedRoot>);
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
      const popup = document.querySelector('[data-slot="dialog-content"]');
      const banner = document.querySelector("[data-in-app-banners]");
      expect(popup).not.toBeNull();
      expect(banner).not.toBeNull();
      // One z class each (tailwind-merge drops ui/dialog's default z-50).
      expect(backdrop?.className).toContain(APP_Z.dialog);
      expect(popup?.className).toContain(APP_Z.dialog);
      expect(backdrop?.className.split(/\s+/)).not.toContain("z-50");
      expect(popup?.className.split(/\s+/)).not.toContain("z-50");
      // Same themed root, so the z-indexes compare directly.
      expect(zOf(backdrop)).toBeGreaterThan(zOf(banner));
      expect(zOf(popup)).toBeGreaterThan(zOf(banner));
    });
  }

  it("cookie preferences dialog uses APP_Z.dialog", async () => {
    const { getByRole } = render(<CookieConsent {...COOKIE_COLORS} />);
    await act(async () => { getByRole("button").click(); await new Promise((r) => setTimeout(r, 0)); });
    const popup = document.querySelector('[data-slot="dialog-content"]');
    const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
    expect(popup?.className).toContain(APP_Z.dialog);
    expect(backdrop?.className).toContain(APP_Z.dialog);
  });
});
