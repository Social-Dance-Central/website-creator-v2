/**
 * @file QrScannerView.tsx
 * @description The camera view of the management scanner: a live rear-camera
 * feed with a viewfinder, a torch button on phones that have one, and clear
 * camera errors with a retry. Decoding is `startQrScanner`
 * (src/lib/public/qr-scanner.ts); this component only owns the element, the
 * lifecycle (start on mount, stop on unmount or when the tab is hidden, restart
 * when it is shown again) and the torch. Every decoded text goes to `onScan` —
 * what it means is the caller's business. Mount it from a tap: browsers allow
 * the camera and the read-confirmation beep only after a user gesture.
 * Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, RefreshCw } from "lucide-react";
import { QrCameraError, startQrScanner, type QrScannerEngine, type QrScannerHandle } from "@/lib/public/qr-scanner";

export interface QrScannerViewProps {
  onScan: (text: string) => void;
  /** Keep the camera on but drop reads (e.g. while a result sheet is open). */
  paused?: boolean;
  className?: string;
}

export function QrScannerView({ onScan, paused = false, className = "" }: QrScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleRef = useRef<QrScannerHandle | null>(null);
  const onScanRef = useRef(onScan);
  const pausedRef = useRef(paused);
  const [state, setState] = useState<"starting" | "scanning" | "error">("starting");
  const [error, setError] = useState<{ reason: string; message: string } | null>(null);
  const [engine, setEngine] = useState<QrScannerEngine | null>(null);
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  const [attempt, setAttempt] = useState(0);
  onScanRef.current = onScan;
  pausedRef.current = paused;

  const stop = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    setTorch({ available: false, on: false });
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    setState("starting");
    setError(null);
    startQrScanner({
      video,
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
        setTorch({ available: handle.hasTorch(), on: false });
        setState("scanning");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const reason = err instanceof QrCameraError ? err.reason : "failed";
        const message = err instanceof Error ? err.message : "The camera could not be started.";
        setError({ reason, message });
        setState("error");
      });
    return () => {
      cancelled = true;
      stop();
    };
  }, [attempt, stop]);

  // Release the camera while the app is in the background; come back on return.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stop();
      else if (!handleRef.current) setAttempt((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [stop]);

  const toggleTorch = async () => {
    const handle = handleRef.current;
    if (!handle) return;
    const next = !torch.on;
    const applied = await handle.setTorch(next);
    setTorch({ available: true, on: next ? applied : false });
  };

  return (
    <div className={`relative overflow-hidden rounded-2xl bg-black text-white ${className}`} data-testid="qr-scanner-view">
      <video ref={videoRef} className="block h-full w-full object-cover" muted playsInline autoPlay aria-label="Camera" />
      {state === "scanning" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <div className={`h-[62%] w-[72%] max-w-[320px] rounded-2xl border-2 ${paused ? "border-white/30" : "border-white/80"} shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]`} />
        </div>
      )}
      {state === "starting" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm">Starting camera…</div>
      )}
      {state === "error" && error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center text-sm" role="alert">
          <p>{error.message}</p>
          {error.reason !== "unsupported" && (
            <button
              type="button"
              onClick={() => {
                setAttempt((n) => n + 1);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 font-semibold text-black"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
            </button>
          )}
        </div>
      )}
      {state === "scanning" && torch.available && (
        <button
          type="button"
          onClick={() => {
            void toggleTorch();
          }}
          aria-pressed={torch.on}
          aria-label={torch.on ? "Turn the torch off" : "Turn the torch on"}
          className="absolute bottom-3 right-3 rounded-full bg-black/60 p-3 backdrop-blur"
        >
          {torch.on ? <FlashlightOff className="h-5 w-5" aria-hidden="true" /> : <Flashlight className="h-5 w-5" aria-hidden="true" />}
        </button>
      )}
      {state === "scanning" && engine && (
        <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2 py-1 text-[11px] uppercase tracking-wide text-white/80" data-testid="qr-engine">
          {engine === "native" ? "Fast scan" : "Scan"}
        </span>
      )}
    </div>
  );
}
