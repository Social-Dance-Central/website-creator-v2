/**
 * @file qr-scanner.ts
 * @description Camera QR scanner built for a festival entrance: dim light,
 * weak wifi, hundreds of wristbands an hour. Samples the camera (through
 * `requestVideoFrameCallback`, falling back to rAF) at a capped cadence
 * (`decodeIntervalMs`) with the browser's native `BarcodeDetector` when it
 * exists — hardware-accelerated and the fastest path on Android — and otherwise
 * with jsQR on a downscaled luma frame, loaded lazily as its own chunk and
 * cached by the app's service worker so nothing is fetched at the door. The cap
 * matters most for jsQR (iOS): it runs on the main thread, so decoding every
 * single frame pegs the CPU, heats the phone and — after a few minutes, or
 * sooner in Low Power Mode — throttles the whole UI, including the live preview.
 * A read at ~12 fps is plenty at the door and keeps the camera fluid. Rear
 * camera, continuous autofocus, torch when the device has one, and a short
 * vibration + beep on a read so staff need not look at the screen. Repeats of
 * the same code are swallowed for a moment.
 *
 * It only reads text; interpreting it (the wristband id in a profile link) is
 * `parseWristbandScan` in ./wristband-id.ts. Export-safe: no editor imports.
 */

export type QrScannerEngine = "native" | "jsqr";

export type QrScannerStatus = "starting" | "scanning" | "stopped";

export interface QrScanResult {
  /** The decoded text as the QR code carries it. */
  text: string;
  /** `performance.now()` of the decode. */
  at: number;
  engine: QrScannerEngine;
}

export interface QrScannerOptions {
  video: HTMLVideoElement;
  onResult: (result: QrScanResult) => void;
  onStatus?: (status: QrScannerStatus) => void;
  /** Decode failures after start (camera lost, detector broke) — the scanner keeps trying. */
  onError?: (error: Error) => void;
  /** Ignore the same text read again within this many ms. Default 2000. */
  repeatDelayMs?: number;
  /** Vibrate + beep on each accepted read. Default true. */
  feedback?: boolean;
  /** Longest side of the frame handed to the JS decoder. Default 640. */
  maxSide?: number;
  /**
   * Shortest gap between decode attempts, in ms. Caps how hard the decoder works
   * on a sustained scan so the phone stays cool and the preview fluid; the camera
   * still shows every frame. Default 80 (~12 fps). Pass 0 to decode every frame.
   */
  decodeIntervalMs?: number;
  /**
   * Decode only while this returns true (default: always). Lets the view stop
   * the decode work while a result sheet is up — the camera keeps running, so it
   * resumes instantly — instead of decoding frames whose reads are thrown away.
   */
  active?: () => boolean;
  /**
   * Cancels a start that is still opening the camera (the app went to the background
   * meanwhile): the stream is released before it ever reaches `video`, so a late start
   * cannot take the element from the one that replaced it. Aborting later stops the scanner.
   */
  signal?: AbortSignal;
}

export interface QrScannerHandle {
  readonly engine: QrScannerEngine;
  /** Whether the active camera can light its torch. */
  hasTorch(): boolean;
  /** Resolves to the torch state actually applied. */
  setTorch(on: boolean): Promise<boolean>;
  stop(): void;
}

/** Camera errors by cause, so the UI can say the right thing. */
export type QrCameraErrorReason = "unsupported" | "denied" | "not_found" | "in_use" | "failed";

export class QrCameraError extends Error {
  readonly reason: QrCameraErrorReason;
  constructor(reason: QrCameraErrorReason, message: string) {
    super(message);
    this.name = "QrCameraError";
    this.reason = reason;
  }
}

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | ImageBitmap | HTMLCanvasElement): Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorCtor {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}
type JsQr = (data: Uint8ClampedArray, width: number, height: number, options?: { inversionAttempts?: "dontInvert" | "onlyInvert" | "attemptBoth" | "invertFirst" }) => { data: string } | null;

interface Decoder {
  engine: QrScannerEngine;
  decode(video: HTMLVideoElement): Promise<string | null>;
}

/** The native detector when the browser has one that handles QR codes. */
async function nativeDecoder(): Promise<Decoder | null> {
  const Ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const formats = await Ctor.getSupportedFormats();
    if (!formats.includes("qr_code")) return null;
    const detector = new Ctor({ formats: ["qr_code"] });
    return {
      engine: "native",
      async decode(video) {
        const codes = await detector.detect(video);
        const hit = codes.find((c) => typeof c.rawValue === "string" && c.rawValue.length > 0);
        return hit ? hit.rawValue : null;
      },
    };
  } catch {
    return null;
  }
}

/** jsQR over a downscaled frame; `maxSide` bounds the per-frame cost on slow phones. */
async function jsqrDecoder(maxSide: number): Promise<Decoder> {
  const jsQR = (await import("jsqr")).default as unknown as JsQr;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new QrCameraError("unsupported", "This browser cannot read camera frames.");
  return {
    engine: "jsqr",
    decode(video) {
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      if (!sourceWidth || !sourceHeight) return Promise.resolve(null);
      const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.drawImage(video, 0, 0, width, height);
      const image = context.getImageData(0, 0, width, height);
      const code = jsQR(image.data, width, height, { inversionAttempts: "dontInvert" });
      return Promise.resolve(code && code.data ? code.data : null);
    },
  };
}

function cameraError(error: unknown): QrCameraError {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return new QrCameraError("denied", "Camera access was refused. Allow the camera for this site and try again.");
  if (name === "NotFoundError" || name === "OverconstrainedError") return new QrCameraError("not_found", "No camera was found on this device.");
  if (name === "NotReadableError" || name === "AbortError") return new QrCameraError("in_use", "The camera is busy in another app. Close it and try again.");
  return new QrCameraError("failed", error instanceof Error && error.message ? error.message : "The camera could not be started.");
}

/** Rear camera at a size that decodes well; relaxes to any camera when the device has no such thing. */
async function openCamera(): Promise<MediaStream> {
  // Old browsers and insecure origins have no mediaDevices at all.
  const media = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
  if (!media) throw new QrCameraError("unsupported", "This browser cannot use the camera. Open the app in Safari or Chrome.");
  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false },
    { video: { facingMode: "environment" }, audio: false },
    { video: true, audio: false },
  ];
  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await media.getUserMedia(constraints);
    } catch (error) {
      lastError = error;
      const name = error instanceof Error ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError" || name === "NotReadableError") break;
    }
  }
  throw cameraError(lastError);
}

/** Torch and focus live in capabilities the DOM types do not list; both methods are missing on older browsers. */
interface CameraCapabilities {
  torch?: boolean;
  focusMode?: string[];
}
interface CameraTrack {
  stop(): void;
  readonly muted?: boolean;
  addEventListener?: (type: "unmute", listener: () => void) => void;
  removeEventListener?: (type: "unmute", listener: () => void) => void;
  getCapabilities?: () => CameraCapabilities;
  applyConstraints?: (constraints: MediaTrackConstraints) => Promise<void>;
}

/** A short click so staff hear the read without looking. Best effort. */
function beep(context: AudioContext | null) {
  if (!context) return;
  try {
    void context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = 1400;
    gain.gain.value = 0.08;
    oscillator.connect(gain).connect(context.destination);
    const now = context.currentTime;
    oscillator.start(now);
    oscillator.stop(now + 0.09);
  } catch {
    /* no audio: the vibration and the UI still confirm */
  }
}

/**
 * Open the rear camera into `video` and decode frames until `stop()`. Rejects
 * with a {@link QrCameraError} when the camera cannot start (nothing to clean
 * up then). Call it from a user gesture: browsers only allow camera and sound
 * from one.
 */
export async function startQrScanner(options: QrScannerOptions): Promise<QrScannerHandle> {
  const { video, onResult, onStatus, onError, signal } = options;
  const repeatDelayMs = options.repeatDelayMs ?? 2000;
  const feedback = options.feedback ?? true;
  const maxSide = options.maxSide ?? 640;
  const decodeIntervalMs = options.decodeIntervalMs ?? 80;
  const active = options.active;

  const aborted = () => new QrCameraError("failed", "The scanner was stopped while starting.");
  if (signal?.aborted) throw aborted();
  onStatus?.("starting");
  const stream = await openCamera();
  if (signal?.aborted) {
    for (const t of stream.getTracks()) t.stop();
    throw aborted();
  }
  const track = stream.getVideoTracks()[0] as CameraTrack | undefined;
  // Read through a function: TypeScript would otherwise narrow the flag to `false`
  // across the awaits below, although stop() may flip it meanwhile.
  let stopped = false;
  const isStopped = () => stopped;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    signal?.removeEventListener("abort", stop);
    track?.removeEventListener?.("unmute", resume);
    for (const t of stream.getTracks()) t.stop();
    if (video.srcObject === stream) video.srcObject = null;
    void audio?.close().catch(() => undefined);
    onStatus?.("stopped");
  };
  signal?.addEventListener("abort", stop);
  // A camera the system interrupted (screen lock, a call) comes back with the
  // element paused, and a paused element delivers no frames to decode.
  const resume = () => {
    if (!stopped && video.paused) void video.play().catch(() => undefined);
  };
  track?.addEventListener?.("unmute", resume);

  // The sound context must be born inside the gesture that started the scanner.
  const AudioCtor = feedback ? (globalThis as { AudioContext?: typeof AudioContext }).AudioContext : undefined;
  let audio: AudioContext | null = null;
  try {
    audio = AudioCtor ? new AudioCtor() : null;
  } catch {
    audio = null;
  }

  try {
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    await video.play();
    // Continuous autofocus where the camera supports it (ignored elsewhere).
    const capabilities = track?.getCapabilities?.() ?? {};
    if (capabilities.focusMode?.includes("continuous")) {
      await track?.applyConstraints?.({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
    }
  } catch (error) {
    stop();
    throw cameraError(error);
  }

  let decoder: Decoder;
  try {
    decoder = (await nativeDecoder()) ?? (await jsqrDecoder(maxSide));
  } catch (error) {
    stop();
    throw error instanceof QrCameraError ? error : new QrCameraError("unsupported", "This browser cannot decode QR codes.");
  }
  if (isStopped()) throw aborted();

  let lastText = "";
  let lastAt = -Infinity;
  const accept = (text: string) => {
    const at = performance.now();
    if (text === lastText && at - lastAt < repeatDelayMs) return;
    lastText = text;
    lastAt = at;
    if (feedback) {
      try {
        (navigator as { vibrate?: (pattern: number) => boolean }).vibrate?.(80);
      } catch {
        /* unsupported */
      }
      beep(audio);
    }
    onResult({ text, at, engine: decoder.engine });
  };

  // One decode in flight at a time; the next frame is requested only after it settles,
  // so a slow phone simply samples fewer frames instead of queueing work.
  type FrameCallback = () => void;
  const nextFrame: (callback: FrameCallback) => void =
    typeof (video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: FrameCallback) => number }).requestVideoFrameCallback === "function"
      ? (cb) => (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: FrameCallback) => number }).requestVideoFrameCallback(cb)
      : (cb) => requestAnimationFrame(cb);
  let nativeFailures = 0;
  // Sample at the capped cadence (from the decode's start, so a slow decode never
  // overlaps the next) and only when the caller wants reads: the live preview keeps
  // every frame, but the CPU-bound decoder does not run flat out.
  let lastDecodeAt = -Infinity;
  const tick = async () => {
    if (isStopped()) return;
    const now = performance.now();
    const ready = video.readyState >= 2 && video.videoWidth > 0 && track?.muted !== true;
    const due = now - lastDecodeAt >= decodeIntervalMs;
    const wanted = active ? active() : true;
    if (ready && due && wanted) {
      lastDecodeAt = now;
      try {
        const text = await decoder.decode(video);
        nativeFailures = 0;
        if (text) accept(text);
      } catch (error) {
        // A native detector that exists but cannot run (no ML module on this
        // machine) throws on every frame: swap in the JS decoder instead. Only
        // failures in a row count — a camera hiccup must not cost the fast path
        // for the rest of the shift.
        if (decoder.engine === "native" && ++nativeFailures >= 3) {
          try {
            decoder = await jsqrDecoder(maxSide);
          } catch (fallbackError) {
            onError?.(fallbackError instanceof Error ? fallbackError : new Error(String(fallbackError)));
          }
        } else if (decoder.engine !== "native") {
          onError?.(error instanceof Error ? error : new Error(String(error)));
        }
      }
    }
    if (!isStopped()) {
      nextFrame(() => {
        void tick();
      });
    }
  };
  onStatus?.("scanning");
  nextFrame(() => {
    void tick();
  });

  return {
    get engine() {
      return decoder.engine;
    },
    hasTorch() {
      return track?.getCapabilities?.().torch === true;
    },
    async setTorch(on) {
      if (!track?.applyConstraints || track.getCapabilities?.().torch !== true) return false;
      try {
        await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
        return on;
      } catch {
        return false;
      }
    },
    stop,
  };
}
