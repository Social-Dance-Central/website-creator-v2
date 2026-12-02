/**
 * @file qr-scanner.ts
 * @description Camera QR scanner built for a festival entrance: dim light,
 * weak wifi, hundreds of wristbands an hour. Samples the camera (through
 * `requestVideoFrameCallback`, falling back to rAF) at a capped cadence
 * (`decodeIntervalMs`) with the browser's native `BarcodeDetector` when it
 * exists — hardware-accelerated and the fastest path on Android — and otherwise
 * with jsQR. jsQR (iOS, which has no native detector) is synchronous, so a slow
 * phone's decode can block for hundreds of ms; it runs in a Web Worker
 * (`qr-worker.ts`) off the main thread so it never freezes the preview, with a
 * synchronous same-thread decode as the fallback when workers are unavailable or
 * the worker chunk has not been cached yet. The cadence cap (`decodeIntervalMs`)
 * bounds how often either jsQR path runs so sustained scanning does not peg the
 * CPU, heat the phone and — after a few minutes, or sooner in Low Power Mode —
 * throttle the whole device. A read at ~12 fps is plenty at the door. Every
 * decoder, the native one included, gets only the part of the frame the viewer
 * shows, downscaled into one reused canvas (`drawVisibleFrame`): handing the
 * native detector the video itself copies the whole camera frame on every decode,
 * and that churn made the preview lag within a minute on Android. The worker
 * and jsQR load lazily as their own chunk, cached by the service worker. Rear
 * camera, continuous autofocus (only asked for when the camera is not in it
 * already), torch when the device has one (asked for when the camera opens, see
 * `torch`: on Android any constraint change on a running camera cuts its frame
 * rate for good), and a short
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
  /** Longest side of the (visible part of the) frame handed to a decoder, native or JS. Default 640. */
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
  /**
   * Open the camera with its torch lit. The torch is only ever asked for when the
   * camera opens: switching it on a running camera (`applyConstraints`) drops an
   * Android camera to a few frames a second for good (Xiaomi 14: ~25 → ~5, and ~3
   * after switching it off again), so the view restarts the scanner to toggle it.
   */
  torch?: boolean;
}

export interface QrScannerHandle {
  readonly engine: QrScannerEngine;
  /** Whether the active camera can light its torch. */
  hasTorch(): boolean;
  /** Whether the torch is lit (it was asked for at start and the camera has one). */
  torchOn(): boolean;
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
  /** Release anything the decoder holds (e.g. terminate its worker). */
  dispose?(): void;
}

/**
 * Draw the part of the camera frame the viewer actually shows into `canvas`, its
 * longest side at most `maxSide`. The element shows the video `object-cover`, so a
 * portrait stream in a square box loses its top and bottom: only what staff aim at is
 * decoded, and every frame handed to a decoder stays small. An element not laid out
 * (no size) takes the whole frame. Null while the video has no frame yet.
 */
function drawVisibleFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, maxSide: number): { width: number; height: number } | null {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) return null;
  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;
  const boxWidth = video.clientWidth;
  const boxHeight = video.clientHeight;
  if (boxWidth > 0 && boxHeight > 0) {
    const box = boxWidth / boxHeight;
    if (sourceWidth / sourceHeight > box) cropWidth = sourceHeight * box;
    else cropHeight = sourceWidth / box;
  }
  const scale = Math.min(1, maxSide / Math.max(cropWidth, cropHeight));
  const width = Math.max(1, Math.round(cropWidth * scale));
  const height = Math.max(1, Math.round(cropHeight * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.drawImage(video, (sourceWidth - cropWidth) / 2, (sourceHeight - cropHeight) / 2, cropWidth, cropHeight, 0, 0, width, height);
  return { width, height };
}

/**
 * The native detector when the browser has one that handles QR codes. It is handed a
 * small canvas of the visible frame (drawVisibleFrame), reused every time, never the
 * video itself: given the video, Chrome copies the whole camera frame (~3.7 MB at
 * 720p) on every decode, ~12 times a second, and that churn made the preview lag
 * within a minute on Android even with no scan at all.
 */
async function nativeDecoder(maxSide: number): Promise<Decoder | null> {
  const Ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const formats = await Ctor.getSupportedFormats();
    if (!formats.includes("qr_code")) return null;
    const detector = new Ctor({ formats: ["qr_code"] });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    return {
      engine: "native",
      async decode(video) {
        if (context && !drawVisibleFrame(video, canvas, context, maxSide)) return null;
        const codes = await detector.detect(context ? canvas : video);
        const hit = codes.find((c) => typeof c.rawValue === "string" && c.rawValue.length > 0);
        return hit ? hit.rawValue : null;
      },
    };
  } catch {
    return null;
  }
}

/** jsQR over the downscaled visible frame; `maxSide` bounds the per-frame cost on slow phones. */
async function jsqrDecoder(maxSide: number): Promise<Decoder> {
  const jsQR = (await import("jsqr")).default as unknown as JsQr;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new QrCameraError("unsupported", "This browser cannot read camera frames.");
  return {
    engine: "jsqr",
    decode(video) {
      const frame = drawVisibleFrame(video, canvas, context, maxSide);
      if (!frame) return Promise.resolve(null);
      const { width, height } = frame;
      const image = context.getImageData(0, 0, width, height);
      const code = jsQR(image.data, width, height, { inversionAttempts: "dontInvert" });
      return Promise.resolve(code && code.data ? code.data : null);
    },
  };
}

/**
 * jsQR in a Web Worker: the main thread grabs the frame's pixels and transfers
 * them in; the decode runs off-thread, so a slow phone's long decode never
 * freezes the preview. Returns null — so the caller falls back to the
 * synchronous decoder — when workers are unavailable or the worker never answers
 * its ping (its chunk is not cached yet at the door, or the browser choked on it).
 */
async function jsqrWorkerDecoder(maxSide: number): Promise<Decoder | null> {
  if (typeof Worker === "undefined") return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL("./qr-worker.ts", import.meta.url));
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    worker.terminate();
    return null;
  }
  // Only rely on the worker once it has answered: confirms the chunk loaded and runs.
  const ready = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      resolve(false);
    }, 3000);
    worker.onmessage = (event: MessageEvent) => {
      if ((event.data as { pong?: boolean } | null)?.pong) {
        clearTimeout(timer);
        resolve(true);
      }
    };
    worker.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    worker.postMessage({ ping: true });
  });
  if (!ready) {
    worker.terminate();
    return null;
  }

  // One decode in flight at a time (the scan loop awaits each before the next),
  // tracked by a single pending resolver that clears itself when it settles — so a
  // worker that dies mid-shift (its reply never comes) cannot wedge the loop with a
  // `pending` that never clears; a watchdog settles the decode and frees the next.
  let pending: ((text: string | null) => void) | null = null;
  worker.onmessage = (event: MessageEvent) => {
    pending?.((event.data as { text?: string | null } | null)?.text ?? null);
  };
  worker.onerror = () => {
    pending?.(null);
  };
  return {
    engine: "jsqr",
    decode(video) {
      if (pending) return Promise.resolve(null);
      const frame = drawVisibleFrame(video, canvas, context, maxSide);
      if (!frame) return Promise.resolve(null);
      const { width, height } = frame;
      const image = context.getImageData(0, 0, width, height);
      return new Promise<string | null>((resolve) => {
        let done = false;
        const finish = (text: string | null) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (pending === finish) pending = null;
          resolve(text);
        };
        // Comfortably longer than any real decode (hundreds of ms on a slow phone),
        // so it only fires when the worker has gone silent.
        const timer = setTimeout(() => {
          finish(null);
        }, 1500);
        pending = finish;
        worker.postMessage({ buffer: image.data.buffer, width, height }, [image.data.buffer]);
      });
    },
    dispose() {
      pending?.(null);
      worker.terminate();
    },
  };
}

/** The off-thread jsQR decoder when the platform allows it, else the synchronous one. */
async function makeJsqrDecoder(maxSide: number): Promise<Decoder> {
  return (await jsqrWorkerDecoder(maxSide)) ?? (await jsqrDecoder(maxSide));
}

function cameraError(error: unknown): QrCameraError {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return new QrCameraError("denied", "Camera access was refused. Allow the camera for this site and try again.");
  if (name === "NotFoundError" || name === "OverconstrainedError") return new QrCameraError("not_found", "No camera was found on this device.");
  if (name === "NotReadableError" || name === "AbortError") return new QrCameraError("in_use", "The camera is busy in another app. Close it and try again.");
  return new QrCameraError("failed", error instanceof Error && error.message ? error.message : "The camera could not be started.");
}

/** Rear camera at a size that decodes well; relaxes to any camera when the device has no such thing. */
async function openCamera(torch: boolean): Promise<MediaStream> {
  // Old browsers and insecure origins have no mediaDevices at all.
  const media = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
  if (!media) throw new QrCameraError("unsupported", "This browser cannot use the camera. Open the app in Safari or Chrome.");
  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
        // An advanced set is optional: a camera without a torch opens all the same.
        ...(torch ? { advanced: [{ torch: true } as MediaTrackConstraintSet] } : {}),
      },
      audio: false,
    },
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
  getSettings?: () => { focusMode?: string; torch?: boolean };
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
  const stream = await openCamera(options.torch === true);
  if (signal?.aborted) {
    for (const t of stream.getTracks()) t.stop();
    throw aborted();
  }
  const track = stream.getVideoTracks()[0] as CameraTrack | undefined;
  // Read through a function: TypeScript would otherwise narrow the flag to `false`
  // across the awaits below, although stop() may flip it meanwhile.
  let stopped = false;
  // Set once the decoder exists; stop() releases it (terminating a worker).
  let disposeDecoder: (() => void) | null = null;
  const isStopped = () => stopped;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    disposeDecoder?.();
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
    // Continuous autofocus where the camera supports it but is not in it yet. Never
    // re-apply it to a camera already there: on Android (Xiaomi 14, Chrome 158) any
    // focus constraint sends the camera to another capture mode, from ~21 to ~2-4
    // frames a second, and the preview lags for the whole shift.
    const capabilities = track?.getCapabilities?.() ?? {};
    if (capabilities.focusMode?.includes("continuous") && track?.getSettings?.().focusMode !== "continuous") {
      await track?.applyConstraints?.({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
    }
  } catch (error) {
    stop();
    throw cameraError(error);
  }

  let decoder: Decoder;
  try {
    decoder = (await nativeDecoder(maxSide)) ?? (await makeJsqrDecoder(maxSide));
  } catch (error) {
    stop();
    throw error instanceof QrCameraError ? error : new QrCameraError("unsupported", "This browser cannot decode QR codes.");
  }
  disposeDecoder = () => {
    decoder.dispose?.();
  };
  if (isStopped()) {
    disposeDecoder();
    throw aborted();
  }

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
            decoder = await makeJsqrDecoder(maxSide);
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
    torchOn() {
      return track?.getSettings?.().torch === true;
    },
    stop,
  };
}
