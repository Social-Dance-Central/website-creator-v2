/**
 * @file qr-worker.ts
 * @description Web Worker that runs the jsQR decode off the main thread. jsQR is
 * synchronous and, on a slow phone, one decode can block for hundreds of ms —
 * long enough to freeze the live camera preview and the whole UI when it runs on
 * the main thread. Here the main thread (qr-scanner.ts) only grabs each frame's
 * pixels and transfers the buffer in; this worker scans it with jsQR and posts
 * back nothing but the decoded text, so the UI thread never waits on a decode.
 *
 * A `ping` is answered with `pong` so the caller can confirm the worker actually
 * loaded — at a festival door its chunk may not be cached yet, or an old browser
 * may choke on it — and fall back to a synchronous decode otherwise. jsQR is
 * bundled into this chunk (one request), so there is no second chunk to fetch.
 * Export-safe: no editor imports.
 */
import jsQR from "jsqr";

/** Only the slice of the worker global we use, so this file needs no WebWorker lib. */
interface WorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
}
const ctx = self as unknown as WorkerScope;

interface DecodeRequest {
  ping?: true;
  buffer?: ArrayBuffer;
  width?: number;
  height?: number;
}

ctx.onmessage = (event: MessageEvent) => {
  const msg = event.data as DecodeRequest;
  if (msg.ping) {
    ctx.postMessage({ pong: true });
    return;
  }
  if (!msg.buffer || !msg.width || !msg.height) {
    ctx.postMessage({ text: null });
    return;
  }
  const data = new Uint8ClampedArray(msg.buffer);
  const code = jsQR(data, msg.width, msg.height, { inversionAttempts: "dontInvert" });
  ctx.postMessage({ text: code && code.data ? code.data : null });
};
