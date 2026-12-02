import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { QrCameraError, startQrScanner, type QrScannerHandle } from "../qr-scanner";

const jsQR = vi.fn<(data: Uint8ClampedArray, w: number, h: number, options?: object) => { data: string } | null>(() => null);
vi.mock("jsqr", () => ({ default: (...args: [Uint8ClampedArray, number, number, object?]) => jsQR(...args) }));

type FrameCb = () => void;

function makeTrack(capabilities: { torch?: boolean; focusMode?: string[] } = {}, settings: { focusMode?: string; torch?: boolean } = {}) {
  const listeners = new Set<() => void>();
  return {
    kind: "video",
    muted: false,
    stop: vi.fn(),
    getCapabilities: vi.fn(() => capabilities),
    getSettings: vi.fn(() => settings),
    applyConstraints: vi.fn(async () => undefined),
    addEventListener: vi.fn((_type: string, listener: () => void) => listeners.add(listener)),
    removeEventListener: vi.fn((_type: string, listener: () => void) => listeners.delete(listener)),
    /** The system hands the camera back (screen unlocked). */
    unmute() {
      this.muted = false;
      for (const listener of listeners) listener();
    },
  };
}

function makeStream(track = makeTrack()) {
  return { getVideoTracks: () => [track], getTracks: () => [track], track } as unknown as MediaStream & { track: ReturnType<typeof makeTrack> };
}

/** A video element whose frames we drive by hand. */
function makeVideo() {
  const video = document.createElement("video") as HTMLVideoElement & { frame: () => Promise<void>; playSpy: Mock<() => Promise<void>> };
  let pending: FrameCb | null = null;
  const playSpy = vi.fn<() => Promise<void>>(() => Promise.resolve());
  video.play = playSpy;
  video.playSpy = playSpy;
  (video as unknown as { requestVideoFrameCallback: (cb: FrameCb) => number }).requestVideoFrameCallback = (cb) => {
    pending = cb;
    return 1;
  };
  Object.defineProperty(video, "readyState", { value: 4, configurable: true });
  Object.defineProperty(video, "videoWidth", { value: 1280, configurable: true });
  Object.defineProperty(video, "videoHeight", { value: 720, configurable: true });
  // Run the queued frame callback and let the decode (and a lazy decoder import) settle.
  video.frame = async () => {
    const cb = pending;
    pending = null;
    cb?.();
    for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return video;
}

let getUserMedia: ReturnType<typeof vi.fn>;
let vibrate: ReturnType<typeof vi.fn>;
let handle: QrScannerHandle | null = null;

beforeEach(() => {
  getUserMedia = vi.fn(async () => makeStream());
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  vibrate = vi.fn(() => true);
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
  delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
  delete (globalThis as { AudioContext?: unknown }).AudioContext;
  jsQR.mockReset();
  jsQR.mockReturnValue(null);
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    drawImage: vi.fn(),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  handle?.stop();
  handle = null;
});

/**
 * A fake Web Worker driven by `reply`: whatever it returns for a posted message is
 * delivered back via `onmessage` on a microtask; `{ __error: true }` fires `onerror`
 * instead; `undefined` stays silent (the warmup ping then times out).
 */
function installFakeWorker(reply: (msg: { ping?: true; buffer?: ArrayBuffer; width?: number; height?: number }) => unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  class FakeWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    postMessage(msg: { ping?: true; buffer?: ArrayBuffer; width?: number; height?: number }) {
      const out = reply(msg);
      if (out === undefined) return;
      queueMicrotask(() => {
        if (out && (out as { __error?: boolean }).__error) this.onerror?.(new Event("error"));
        else this.onmessage?.({ data: out } as MessageEvent);
      });
    }
    terminate() {}
  }
  (globalThis as { Worker?: unknown }).Worker = FakeWorker;
  return () => {
    if (original) Object.defineProperty(globalThis, "Worker", original);
    else delete (globalThis as { Worker?: unknown }).Worker;
  };
}

function installNativeDetector(detect: (source: unknown) => Promise<Array<{ rawValue: string }>>, formats = ["qr_code"]) {
  class FakeDetector {
    static getSupportedFormats = vi.fn(async () => formats);
    detect = vi.fn(detect);
  }
  (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = FakeDetector;
  return FakeDetector;
}

describe("startQrScanner", () => {
  it("opens the rear camera, plays inline, and decodes with the native detector when available", async () => {
    const Detector = installNativeDetector(async () => [{ rawValue: "HTTPS://SOCIAL.EXAMPLE.COM/7K3M9QX2" }]);
    const video = makeVideo();
    const onResult = vi.fn();
    const onStatus = vi.fn();
    handle = await startQrScanner({ video, onResult, onStatus });

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    const constraints = getUserMedia.mock.calls[0]?.[0] as MediaStreamConstraints;
    expect((constraints.video as MediaTrackConstraints).facingMode).toEqual({ ideal: "environment" });
    expect(video.playSpy).toHaveBeenCalled();
    expect(video.muted).toBe(true);
    expect(video.getAttribute("playsinline")).toBe("");
    expect(Detector.getSupportedFormats).toHaveBeenCalled();
    expect(handle.engine).toBe("native");
    expect(onStatus.mock.calls.map((c) => c[0])).toEqual(["starting", "scanning"]);

    await video.frame();
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0]?.[0]).toMatchObject({ text: "HTTPS://SOCIAL.EXAMPLE.COM/7K3M9QX2", engine: "native" });
    expect(vibrate).toHaveBeenCalledWith(80);
  });

  it("hands the native detector one reused small canvas of the visible frame, never the video itself", async () => {
    const sources: unknown[] = [];
    installNativeDetector(async (source) => {
      sources.push(source);
      return [];
    });
    const drawImage = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    // A portrait stream shown `object-cover` in a square box: its top and bottom are off screen.
    const video = makeVideo();
    Object.defineProperty(video, "videoWidth", { value: 720, configurable: true });
    Object.defineProperty(video, "videoHeight", { value: 1280, configurable: true });
    Object.defineProperty(video, "clientWidth", { value: 360, configurable: true });
    Object.defineProperty(video, "clientHeight", { value: 360, configurable: true });
    handle = await startQrScanner({ video, onResult: vi.fn(), feedback: false, decodeIntervalMs: 0, maxSide: 480 });

    await video.frame();
    await video.frame();
    expect(sources).toHaveLength(2);
    expect(sources[0]).toBeInstanceOf(HTMLCanvasElement);
    expect(sources[1]).toBe(sources[0]);
    const canvas = sources[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([480, 480]);
    // The centre 720x720 square of the 720x1280 frame, scaled to 480.
    expect(drawImage).toHaveBeenLastCalledWith(video, 0, 280, 720, 720, 0, 0, 480, 480);
  });

  it("swallows repeats of the same code inside the repeat window, but not a different code", async () => {
    let value = "A";
    installNativeDetector(async () => [{ rawValue: value }]);
    const video = makeVideo();
    const onResult = vi.fn();
    handle = await startQrScanner({ video, onResult, repeatDelayMs: 1000, feedback: false });
    const now = vi.spyOn(performance, "now");
    now.mockReturnValue(0);
    await video.frame();
    now.mockReturnValue(500);
    await video.frame();
    expect(onResult).toHaveBeenCalledTimes(1);
    value = "B";
    now.mockReturnValue(600);
    await video.frame();
    expect(onResult).toHaveBeenCalledTimes(2);
    value = "A";
    now.mockReturnValue(1700);
    await video.frame();
    expect(onResult).toHaveBeenCalledTimes(3);
    expect(vibrate).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it("falls back to jsQR on a downscaled frame when there is no native detector", async () => {
    jsQR.mockReturnValueOnce(null).mockReturnValueOnce({ data: "7K3M9QX2" });
    const video = makeVideo();
    const onResult = vi.fn();
    handle = await startQrScanner({ video, onResult, maxSide: 640, feedback: false, decodeIntervalMs: 0 });
    expect(handle.engine).toBe("jsqr");
    await video.frame();
    expect(onResult).not.toHaveBeenCalled();
    await video.frame();
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ text: "7K3M9QX2", engine: "jsqr" }));
    // 1280x720 scaled to the 640 bound.
    expect(jsQR).toHaveBeenLastCalledWith(expect.any(Uint8ClampedArray), 640, 360, { inversionAttempts: "dontInvert" });
  });

  it("ignores a native detector that does not list QR codes", async () => {
    installNativeDetector(async () => [{ rawValue: "x" }], ["ean_13"]);
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), feedback: false });
    expect(handle.engine).toBe("jsqr");
  });

  it("switches to jsQR when the native detector keeps throwing", async () => {
    installNativeDetector(async () => {
      throw new Error("ML module missing");
    });
    jsQR.mockReturnValue({ data: "FROM-JS" });
    const video = makeVideo();
    const onResult = vi.fn();
    const onError = vi.fn();
    handle = await startQrScanner({ video, onResult, onError, feedback: false, decodeIntervalMs: 0 });
    expect(handle.engine).toBe("native");
    await video.frame();
    await video.frame();
    await video.frame();
    expect(handle.engine).toBe("jsqr");
    expect(onError).not.toHaveBeenCalled();
    await video.frame();
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ text: "FROM-JS" }));
  });

  it("keeps the fast detector through a few failed frames that are not in a row", async () => {
    let fail = true;
    installNativeDetector(async () => {
      if (fail) throw new Error("no frame");
      return [];
    });
    const video = makeVideo();
    handle = await startQrScanner({ video, onResult: vi.fn(), feedback: false, decodeIntervalMs: 0 });
    await video.frame();
    await video.frame();
    fail = false;
    await video.frame();
    fail = true;
    await video.frame();
    await video.frame();
    expect(handle.engine).toBe("native");
    await video.frame();
    expect(handle.engine).toBe("jsqr");
  });

  it("does not decode while the system holds the camera, and plays again when it hands it back", async () => {
    const track = makeTrack();
    getUserMedia.mockResolvedValue(makeStream(track));
    let detects = 0;
    installNativeDetector(async () => {
      detects += 1;
      return [];
    });
    const video = makeVideo();
    handle = await startQrScanner({ video, onResult: vi.fn(), feedback: false });
    track.muted = true;
    await video.frame();
    await video.frame();
    expect(detects).toBe(0);
    const plays = video.playSpy.mock.calls.length;
    Object.defineProperty(video, "paused", { value: true, configurable: true });
    track.unmute();
    expect(video.playSpy).toHaveBeenCalledTimes(plays + 1);
    await video.frame();
    expect(detects).toBe(1);
    handle.stop();
    handle = null;
    expect(track.removeEventListener).toHaveBeenCalledWith("unmute", expect.any(Function));
  });

  it("releases a camera that opens after the start was aborted, without touching the video", async () => {
    const track = makeTrack();
    let open: (stream: MediaStream) => void = () => undefined;
    getUserMedia.mockReturnValueOnce(
      new Promise<MediaStream>((resolve) => {
        open = resolve;
      }),
    );
    installNativeDetector(async () => []);
    const video = makeVideo();
    const abort = new AbortController();
    const started = startQrScanner({ video, onResult: vi.fn(), feedback: false, signal: abort.signal });
    await Promise.resolve();
    abort.abort();
    open(makeStream(track));
    await expect(started).rejects.toMatchObject({ reason: "failed" });
    expect(track.stop).toHaveBeenCalled();
    expect(video.srcObject ?? null).toBeNull();
    expect(video.playSpy).not.toHaveBeenCalled();

    await expect(startQrScanner({ video, onResult: vi.fn(), signal: abort.signal })).rejects.toBeInstanceOf(QrCameraError);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("stops when the start's signal is aborted later", async () => {
    const track = makeTrack();
    getUserMedia.mockResolvedValue(makeStream(track));
    installNativeDetector(async () => []);
    const abort = new AbortController();
    const onStatus = vi.fn();
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), onStatus, feedback: false, signal: abort.signal });
    abort.abort();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith("stopped");
  });

  it("skips frames until the video has data", async () => {
    installNativeDetector(async () => [{ rawValue: "x" }]);
    const video = makeVideo();
    Object.defineProperty(video, "readyState", { value: 0, configurable: true });
    const onResult = vi.fn();
    handle = await startQrScanner({ video, onResult, feedback: false });
    await video.frame();
    expect(onResult).not.toHaveBeenCalled();
    Object.defineProperty(video, "readyState", { value: 4, configurable: true });
    await video.frame();
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("decodes jsQR in a worker (off the main thread) when one is available", async () => {
    const restore = installFakeWorker((msg) => (msg.ping ? { pong: true } : { text: "WORKER-CODE" }));
    try {
      const video = makeVideo();
      const onResult = vi.fn();
      // No native detector installed in this test, so the jsQR path is chosen.
      handle = await startQrScanner({ video, onResult, feedback: false, decodeIntervalMs: 0 });
      expect(handle.engine).toBe("jsqr");
      await video.frame();
      expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ text: "WORKER-CODE", engine: "jsqr" }));
      // The synchronous jsQR never ran: the worker handled it.
      expect(jsQR).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it("falls back to the synchronous decoder when the worker cannot start", async () => {
    const restore = installFakeWorker((msg) => (msg.ping ? { __error: true } : undefined));
    try {
      jsQR.mockReturnValue({ data: "SYNC-CODE" });
      const video = makeVideo();
      const onResult = vi.fn();
      handle = await startQrScanner({ video, onResult, feedback: false, decodeIntervalMs: 0 });
      expect(handle.engine).toBe("jsqr");
      await video.frame();
      // The worker never answered its ping, so the main-thread jsQR took over.
      expect(jsQR).toHaveBeenCalled();
      expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ text: "SYNC-CODE", engine: "jsqr" }));
    } finally {
      restore();
    }
  });

  it("caps the decode cadence: a frame too soon after a decode is skipped", async () => {
    let detects = 0;
    installNativeDetector(async () => {
      detects += 1;
      return [];
    });
    const video = makeVideo();
    const now = vi.spyOn(performance, "now");
    now.mockReturnValue(1000);
    // Default cadence is 80 ms (~12 fps).
    handle = await startQrScanner({ video, onResult: vi.fn(), feedback: false });
    now.mockReturnValue(1000);
    await video.frame();
    expect(detects).toBe(1); // first frame always decodes
    now.mockReturnValue(1040);
    await video.frame();
    expect(detects).toBe(1); // 40 ms < 80 ms: skipped
    now.mockReturnValue(1100);
    await video.frame();
    expect(detects).toBe(2); // 100 ms since the last decode: runs again
    now.mockRestore();
  });

  it("does not decode while inactive, and resumes when active again", async () => {
    let detects = 0;
    installNativeDetector(async () => {
      detects += 1;
      return [];
    });
    const video = makeVideo();
    let on = false;
    handle = await startQrScanner({ video, onResult: vi.fn(), feedback: false, decodeIntervalMs: 0, active: () => on });
    await video.frame();
    await video.frame();
    expect(detects).toBe(0); // inactive (e.g. a result sheet is up): no decode work
    on = true;
    await video.frame();
    expect(detects).toBe(1); // camera never stopped, so reads resume at once
  });

  it("asks for continuous autofocus when the camera is not in it yet, and exposes the torch", async () => {
    const track = makeTrack({ torch: true, focusMode: ["continuous", "manual"] });
    getUserMedia.mockResolvedValue(makeStream(track));
    installNativeDetector(async () => []);
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), feedback: false });
    expect(track.applyConstraints).toHaveBeenCalledTimes(1);
    expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
    expect(handle.hasTorch()).toBe(true);
    expect(handle.torchOn()).toBe(false);
    const constraints = getUserMedia.mock.calls[0]?.[0] as MediaStreamConstraints;
    expect((constraints.video as MediaTrackConstraints).advanced).toBeUndefined();
  });

  it("asks for the torch when the camera opens, never on the running camera (that slows Android cameras for good)", async () => {
    const track = makeTrack({ torch: true, focusMode: ["continuous"] }, { focusMode: "continuous", torch: true });
    getUserMedia.mockResolvedValue(makeStream(track));
    installNativeDetector(async () => []);
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), feedback: false, torch: true });
    const constraints = getUserMedia.mock.calls[0]?.[0] as MediaStreamConstraints;
    expect((constraints.video as MediaTrackConstraints).advanced).toEqual([{ torch: true }]);
    expect((constraints.video as MediaTrackConstraints).frameRate).toEqual({ ideal: 30 });
    expect(track.applyConstraints).not.toHaveBeenCalled();
    expect(handle.torchOn()).toBe(true);
  });

  it("leaves a camera already in continuous autofocus alone (re-applying it slows Android cameras to a few fps)", async () => {
    const track = makeTrack({ torch: true, focusMode: ["continuous", "manual"] }, { focusMode: "continuous" });
    getUserMedia.mockResolvedValue(makeStream(track));
    installNativeDetector(async () => []);
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), feedback: false });
    expect(track.applyConstraints).not.toHaveBeenCalled();
  });

  it("reports no torch on cameras without one", async () => {
    installNativeDetector(async () => []);
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), feedback: false });
    expect(handle.hasTorch()).toBe(false);
    expect(handle.torchOn()).toBe(false);
  });

  it("stops the tracks, detaches the stream and stops decoding", async () => {
    const track = makeTrack();
    getUserMedia.mockResolvedValue(makeStream(track));
    installNativeDetector(async () => [{ rawValue: "x" }]);
    const video = makeVideo();
    const onResult = vi.fn();
    const onStatus = vi.fn();
    handle = await startQrScanner({ video, onResult, onStatus, feedback: false });
    handle.stop();
    handle.stop();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
    expect(onStatus).toHaveBeenLastCalledWith("stopped");
    expect(onStatus.mock.calls.filter((c) => c[0] === "stopped")).toHaveLength(1);
    await video.frame();
    expect(onResult).not.toHaveBeenCalled();
    handle = null;
  });

  it("relaxes the constraints when the ideal camera is not there, and maps camera errors", async () => {
    const notFound = Object.assign(new Error("no cam"), { name: "OverconstrainedError" });
    getUserMedia.mockRejectedValueOnce(notFound).mockResolvedValueOnce(makeStream());
    installNativeDetector(async () => []);
    handle = await startQrScanner({ video: makeVideo(), onResult: vi.fn(), feedback: false });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect((getUserMedia.mock.calls[1]?.[0] as MediaStreamConstraints).video).toEqual({ facingMode: "environment" });
    handle.stop();
    handle = null;

    getUserMedia.mockReset();
    getUserMedia.mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    await expect(startQrScanner({ video: makeVideo(), onResult: vi.fn() })).rejects.toMatchObject({ name: "QrCameraError", reason: "denied" });
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    getUserMedia.mockReset();
    getUserMedia.mockRejectedValue(Object.assign(new Error("busy"), { name: "NotReadableError" }));
    await expect(startQrScanner({ video: makeVideo(), onResult: vi.fn() })).rejects.toMatchObject({ reason: "in_use" });

    getUserMedia.mockReset();
    getUserMedia.mockRejectedValue(Object.assign(new Error("none"), { name: "NotFoundError" }));
    await expect(startQrScanner({ video: makeVideo(), onResult: vi.fn() })).rejects.toMatchObject({ reason: "not_found" });
    expect(getUserMedia).toHaveBeenCalledTimes(3);
  });

  it("rejects as unsupported without mediaDevices", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    await expect(startQrScanner({ video: makeVideo(), onResult: vi.fn() })).rejects.toBeInstanceOf(QrCameraError);
  });

  it("releases the camera when playback fails", async () => {
    const track = makeTrack();
    getUserMedia.mockResolvedValue(makeStream(track));
    const video = makeVideo();
    video.playSpy.mockImplementation(() => Promise.reject(Object.assign(new Error("nope"), { name: "AbortError" })));
    await expect(startQrScanner({ video, onResult: vi.fn() })).rejects.toMatchObject({ reason: "in_use" });
    expect(track.stop).toHaveBeenCalled();
  });
});
