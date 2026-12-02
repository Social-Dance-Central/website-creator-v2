import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QrScannerHandle, QrScannerOptions } from "@/lib/public/qr-scanner";
import type * as QrScannerModule from "@/lib/public/qr-scanner";
import { QrScannerView } from "../QrScannerView";

// Each start waits until the test opens its camera, like a phone does after a lock screen.
interface Start {
  options: QrScannerOptions;
  handle: QrScannerHandle & { stop: ReturnType<typeof vi.fn> };
  open: () => void;
}
const starts: Start[] = [];
let torchAvailable = false;
vi.mock("@/lib/public/qr-scanner", async () => {
  const actual = await vi.importActual<typeof QrScannerModule>("@/lib/public/qr-scanner");
  return {
    ...actual,
    startQrScanner: vi.fn(
      (options: QrScannerOptions) =>
        new Promise<QrScannerHandle>((resolve) => {
          const handle = { engine: "native" as const, hasTorch: () => torchAvailable, torchOn: () => options.torch === true, stop: vi.fn() };
          starts.push({
            options,
            handle,
            open: () => {
              resolve(handle);
            },
          });
        }),
    ),
  };
});

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

afterEach(() => {
  starts.length = 0;
  torchAvailable = false;
  setVisibility("visible");
});

/** The scanners still running: opened, never stopped. */
const running = () => starts.filter((s) => s.handle.stop.mock.calls.length === 0 && !s.options.signal?.aborted);

describe("QrScannerView", () => {
  it("stops the camera in the background and starts one again on return", async () => {
    render(<QrScannerView onScan={vi.fn()} />);
    expect(starts).toHaveLength(1);
    await act(async () => starts[0]?.open());
    expect(await screen.findByTestId("qr-engine")).toBeInTheDocument();

    setVisibility("hidden");
    expect(starts[0]?.handle.stop).toHaveBeenCalled();
    expect(starts).toHaveLength(1);

    setVisibility("visible");
    expect(starts).toHaveLength(2);
    await act(async () => starts[1]?.open());
    expect(running()).toEqual([starts[1]]);
  });

  it("keeps one camera when the lock screen flicks the page while a start is still opening", async () => {
    render(<QrScannerView onScan={vi.fn()} />);
    await act(async () => starts[0]?.open());

    setVisibility("hidden");
    setVisibility("visible");
    setVisibility("hidden");
    setVisibility("visible");
    expect(starts).toHaveLength(3);
    expect(starts[1]?.options.signal?.aborted).toBe(true);

    // The camera asked for during the flicker opens last; it must not survive.
    await act(async () => starts[2]?.open());
    await act(async () => starts[1]?.open());
    expect(starts[1]?.handle.stop).toHaveBeenCalled();
    expect(running()).toEqual([starts[2]]);
  });

  it("toggles the torch by reopening the camera with it asked for (never switched on a running camera)", async () => {
    torchAvailable = true;
    render(<QrScannerView onScan={vi.fn()} />);
    expect(starts[0]?.options.torch).toBe(false);
    await act(async () => starts[0]?.open());
    const button = await screen.findByRole("button", { pressed: false });
    act(() => {
      button.click();
    });
    expect(starts[0]?.handle.stop).toHaveBeenCalled();
    expect(starts).toHaveLength(2);
    expect(starts[1]?.options.torch).toBe(true);
    await act(async () => starts[1]?.open());
    expect(await screen.findByRole("button", { pressed: true })).toBeInTheDocument();
    expect(running()).toEqual([starts[1]]);
  });

  it("does not open the camera while the app is in the background", () => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    render(<QrScannerView onScan={vi.fn()} />);
    expect(starts).toHaveLength(0);
    setVisibility("visible");
    expect(starts).toHaveLength(1);
  });
});
