import { afterEach, describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import CountdownSection from "../CountdownSection";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";

// Returns a local date string (YYYY-MM-DD) that is `daysAhead` days from now.
function localDateString(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

describe("CountdownSection — no date", () => {
  it("renders a prompt when targetDate is not provided", () => {
    const { getByText } = render(<CountdownSection />);
    expect(getByText("Set a target date to display the countdown")).toBeTruthy();
  });
});

describe("CountdownSection — expired", () => {
  it("renders the expired text when the target date is in the past", () => {
    const { getByText } = render(
      <CountdownSection targetDate="2020-01-01" targetTime="00:00" expiredText="The event has passed" />,
    );
    expect(getByText("The event has passed")).toBeTruthy();
  });

  it("uses the default expired text when expiredText is not supplied", () => {
    const { getByText } = render(
      <CountdownSection targetDate="2020-01-01" targetTime="00:00" />,
    );
    expect(getByText("Event Started!")).toBeTruthy();
  });

  it("treats an unparseable target date as expired instead of rendering NaN", () => {
    const { getByText, queryByText } = render(
      <CountdownSection targetDate="not-a-date" targetTime="00:00" expiredText="done" />,
    );
    expect(getByText("done")).toBeTruthy();
    expect(queryByText("NaN")).toBeNull();
  });
});

describe("CountdownSection — active countdown (cards style)", () => {
  it("renders the DAYS label in the default cards style", () => {
    const { getByText } = render(
      <CountdownSection targetDate={localDateString(5)} targetTime="12:00" />,
    );
    expect(getByText("DAYS")).toBeTruthy();
  });

  it("renders the HOURS, MINUTES, SECONDS labels in the default cards style", () => {
    const { getByText } = render(
      <CountdownSection targetDate={localDateString(5)} targetTime="12:00" />,
    );
    expect(getByText("HOURS")).toBeTruthy();
    expect(getByText("MINUTES")).toBeTruthy();
    expect(getByText("SECONDS")).toBeTruthy();
  });

  it("clears the interval timer on unmount without throwing", () => {
    // Use a real-time future date so the calculation doesn't produce NaN
    // (vi.useFakeTimers breaks toLocaleString in jsdom; we avoid it here)
    const futureDate = localDateString(2);
    const { unmount } = render(
      <CountdownSection targetDate={futureDate} targetTime="12:00" />,
    );
    // The component mounted and set up a setInterval — unmount must clear it cleanly
    expect(() => { unmount(); }).not.toThrow();
  });
});

describe("CountdownSection — style variants", () => {
  const TARGET = localDateString(3);

  it("renders DAYS label with the simple style", () => {
    const { getByText } = render(
      <CountdownSection targetDate={TARGET} targetTime="12:00" style="simple" />,
    );
    expect(getByText("DAYS")).toBeTruthy();
  });

  it("renders DAYS label with the flip style", () => {
    const { getByText } = render(
      <CountdownSection targetDate={TARGET} targetTime="12:00" style="flip" />,
    );
    expect(getByText("DAYS")).toBeTruthy();
  });

  it("renders numeric countdown values with the minimal style", () => {
    // Minimal renders big numbers separated by colons — just verify tabular-nums elements exist
    const { container } = render(
      <CountdownSection targetDate={TARGET} targetTime="12:00" style="minimal" />,
    );
    const nums = container.querySelectorAll(".tabular-nums");
    expect(nums.length).toBeGreaterThan(0);
  });

  it("renders DAYS label with the circles style", () => {
    const { getByText } = render(
      <CountdownSection targetDate={TARGET} targetTime="12:00" style="circles" />,
    );
    expect(getByText("DAYS")).toBeTruthy();
  });

  it("renders DAYS label with the underline style", () => {
    const { getByText } = render(
      <CountdownSection targetDate={TARGET} targetTime="12:00" style="underline" />,
    );
    expect(getByText("DAYS")).toBeTruthy();
  });
});

describe("CountdownSection — localized unit labels", () => {
  it("renders Spanish unit labels under a Spanish language provider", () => {
    const { getByText } = render(
      <PublicLanguageProvider value="es">
        <CountdownSection targetDate={localDateString(5)} targetTime="12:00" />
      </PublicLanguageProvider>,
    );
    expect(getByText("DÍAS")).toBeTruthy();
    expect(getByText("HORAS")).toBeTruthy();
    expect(getByText("MINUTOS")).toBeTruthy();
    expect(getByText("SEGUNDOS")).toBeTruthy();
  });

  it("falls back to English labels outside a provider", () => {
    const { getByText } = render(
      <CountdownSection targetDate={localDateString(5)} targetTime="12:00" />,
    );
    expect(getByText("DAYS")).toBeTruthy();
    expect(getByText("SECONDS")).toBeTruthy();
  });
});

describe("CountdownSection — hide seconds", () => {
  it("omits the seconds unit when showSeconds is false", () => {
    const { getByText, queryByText } = render(
      <CountdownSection targetDate={localDateString(5)} targetTime="12:00" showSeconds={false} />,
    );
    expect(getByText("DAYS")).toBeTruthy();
    expect(getByText("MINUTES")).toBeTruthy();
    expect(queryByText("SECONDS")).toBeNull();
  });

  it("shows the seconds unit by default", () => {
    const { getByText } = render(
      <CountdownSection targetDate={localDateString(5)} targetTime="12:00" />,
    );
    expect(getByText("SECONDS")).toBeTruthy();
  });
});

describe("CountdownSection — alignment", () => {
  it("applies left alignment class on expired banner", () => {
    const { container } = render(
      <CountdownSection targetDate="2020-01-01" expiredText="done" alignment="left" />,
    );
    expect(container.querySelector(".justify-start")).not.toBeNull();
  });

  it("applies right alignment class on expired banner", () => {
    const { container } = render(
      <CountdownSection targetDate="2020-01-01" expiredText="done" alignment="right" />,
    );
    expect(container.querySelector(".justify-end")).not.toBeNull();
  });

  it("defaults to center alignment when alignment is not provided", () => {
    const { container } = render(
      <CountdownSection targetDate="2020-01-01" expiredText="done" />,
    );
    expect(container.querySelector(".justify-center")).not.toBeNull();
  });
});

describe("CountdownSection — time zone (DST)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads the offset at the target instant, not at a UTC reading of the wall time", () => {
    // Madrid springs forward on 2026-03-29 at 01:00 UTC. 01:30 local that morning is still
    // CET (+1), i.e. 00:30 UTC. Reading the offset at 01:30 UTC (already CEST) would land an
    // hour early, in the past, and show the expired text.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-29T00:00:00Z"));
    const { getByText, queryByText } = render(
      <CountdownSection targetDate="2026-03-29" targetTime="01:30" timezone="Europe/Madrid" />,
    );
    expect(queryByText("Event Started!")).toBeNull();
    expect(getByText("30")).toBeTruthy(); // 30 minutes left
  });

  it("falls back to local time for an unknown zone", () => {
    const { getByText } = render(
      <CountdownSection targetDate="2020-01-01" targetTime="00:00" timezone="Mars/Olympus" expiredText="gone" />,
    );
    expect(getByText("gone")).toBeTruthy();
  });
});
