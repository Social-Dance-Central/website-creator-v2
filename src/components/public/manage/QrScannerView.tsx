/**
 * @file QrScannerView.tsx
 * @description The camera view of the management scanner: a live rear-camera
 * feed with a viewfinder, a torch button on phones that have one, and clear
 * camera errors with a retry. Decoding is `startQrScanner`
 * (src/lib/public/qr-scanner.ts); this component only owns the element, the
 * lifecycle (start on mount, stop on unmount or when the tab is hidden, restart
 * when it is shown again — one start per visible spell, an unfinished one
 * aborted) and the torch, which is asked for when the camera opens: toggling it
 * restarts the camera (switching it on a running Android camera cuts its frame
 * rate for good). Every decoded text goes to `onScan` —
 * what it means is the caller's business. Mount it from a tap: browsers allow
 * the camera and the read-confirmation beep only after a user gesture. Nothing
 * over the live video uses a backdrop blur: the browser would re-blur it on every
 * camera frame. Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, RefreshCw } from "lucide-react";
import { QrCameraError, startQrScanner, type QrCameraErrorReason, type QrScannerEngine, type QrScannerHandle } from "@/lib/public/qr-scanner";
import type { ManageStringKey } from "@/lib/public/manage-strings";
import { useManageText } from "./manage-ui";

/** The translated sentence of each camera failure; the engine's own English text stays as the detail. */
const CAMERA_ERROR_TEXT: Record<QrCameraErrorReason, ManageStringKey> = {
  unsupported: "cameraUnsupported",
  denied: "cameraDenied",
  not_found: "cameraNotFound",
  in_use: "cameraInUse",
  failed: "cameraFailed",
};

export interface QrScannerViewProps {
  onScan: (text: string) => void;
  /** Keep the camera on but drop reads (e.g. while a result sheet is open). */
  paused?: boolean;
  className?: string;
}

export function QrScannerView({ onScan, paused = false, className = "" }: QrScannerViewProps) {
  const text = useManageText();
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleRef = useRef<QrScannerHandle | null>(null);
  const onScanRef = useRef(onScan);
  const pausedRef = useRef(paused);
  const [state, setState] = useState<"starting" | "scanning" | "error">("starting");
  const [error, setError] = useState<{ reason: QrCameraErrorReason; message: string } | null>(null);
  const [engine, setEngine] = useState<QrScannerEngine | null>(null);
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  // The torch is asked for when the camera opens (see `torch` in startQrScanner), so
  // toggling it restarts the scanner with the new wish.
  const [torchWanted, setTorchWanted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(() => document.visibilityState !== "hidden");
  onScanRef.current = onScan;
  pausedRef.current = paused;

  const stop = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    setTorch({ available: false, on: false });
  }, []);

  // The camera runs only while the app is on screen. A lock screen can flick the
  // page hidden and visible several times while a start is still opening the
  // camera: each spell is its own run here, and the cleanup aborts an unfinished
  // start, so two cameras never decode into the same element.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !visible) return;
    let cancelled = false;
    const abort = new AbortController();
    setState("starting");
    setError(null);
    startQrScanner({
      video,
      signal: abort.signal,
      torch: torchWanted,
      // Don't even decode while paused (a result sheet is up): the camera keeps
      // running and reads resume the instant it closes.
      active: () => !pausedRef.current,
      onResult: (result) => {
        if (!pausedRef.current) onScanRef.current(result.text);
      },
    })
      .then((handle) => {
        if (cancelled) {
          handle.stop();
          return;
        }
        handleRef.current = handle;
        setEngine(handle.engine);
        setTorch({ available: handle.hasTorch(), on: handle.torchOn() });
        setState("scanning");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const reason: QrCameraErrorReason = err instanceof QrCameraError ? err.reason : "failed";
        const message = err instanceof Error ? err.message : "";
        setError({ reason, message });
        setState("error");
      });
    return () => {
      cancelled = true;
      abort.abort();
      stop();
    };
  }, [attempt, visible, torchWanted, stop]);

  useEffect(() => {
    const onVisibility = () => {
      setVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const toggleTorch = () => {
    setTorchWanted(!torch.on);
  };

  return (
    <div className={`relative overflow-hidden rounded-2xl bg-black text-white ${className}`} data-testid="qr-scanner-view">
      <video ref={videoRef} className="block h-full w-full object-cover" muted playsInline autoPlay aria-label={text("camera")} />
      {state === "scanning" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <div className={`h-[62%] w-[72%] max-w-[320px] rounded-2xl border-2 ${paused ? "border-white/30" : "border-white/80"} shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]`} />
        </div>
      )}
      {state === "starting" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm">{text("startingCamera")}</div>
      )}
      {state === "error" && error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center text-sm" role="alert">
          <p>{text(CAMERA_ERROR_TEXT[error.reason])}</p>
          {error.reason === "failed" && error.message && (
            <details className="text-xs opacity-70">
              <summary className="cursor-pointer">{text("errDetails")}</summary>
              <code className="mt-1 block break-words">{error.message}</code>
            </details>
          )}
          {error.reason !== "unsupported" && (
            <button
              type="button"
              onClick={() => {
                setAttempt((n) => n + 1);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 font-semibold text-black"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> {text("tryAgain")}
            </button>
          )}
        </div>
      )}
      {state === "scanning" && torch.available && (
        <button
          type="button"
          onClick={() => {
            toggleTorch();
          }}
          aria-pressed={torch.on}
          aria-label={torch.on ? text("torchOff") : text("torchOn")}
          className="absolute bottom-3 right-3 rounded-full bg-black/70 p-3"
        >
          {torch.on ? <FlashlightOff className="h-5 w-5" aria-hidden="true" /> : <Flashlight className="h-5 w-5" aria-hidden="true" />}
        </button>
      )}
      {state === "scanning" && engine && (
        <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2 py-1 text-[11px] uppercase tracking-wide text-white/80" data-testid="qr-engine">
          {engine === "native" ? text("fastScan") : text("scanEngine")}
        </span>
      )}
    </div>
  );
}
