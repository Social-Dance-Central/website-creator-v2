/**
 * @file wristband-print.ts
 * @description Turns a batch of generated wristband codes into what the
 * wristband printer needs (the /manage Codes tab): a CSV of codes and the exact
 * QR text for printers that make the QR codes themselves, and an A4 print sheet
 * of ready-made QR codes (saved as PDF from the browser's print dialog) for
 * printers that want artwork. Both encode the same uppercase link from
 * `wristbandQrText`, so the QR stays in QR alphanumeric mode (smaller, faster to
 * scan) and opens the attendee's profile when scanned with a phone camera.
 *
 * QR codes use error correction level Q (about 25% of the code can be damaged)
 * because wristbands bend and scuff, with the standard 4-module quiet zone.
 * The QR encoder (`uqr`) is loaded lazily: only this tab ever needs it.
 * Export-safe.
 */
import { wristbandQrText } from "./wristband-id";

export interface PrintableCode {
  id: string;
  batch: string;
  /** `https://<app host>` the QR code points at. */
  base_url: string;
}

/** Hosts that are deployment addresses, not a festival's lasting public address. */
const TEMPORARY_HOST = /\.(up\.railway\.app|railway\.app|vercel\.app|netlify\.app|pages\.dev|localhost)$|^localhost$|^127\.0\.0\.1$/;

export type BaseUrlResult =
  | { ok: true; origin: string; temporary: boolean }
  | { ok: false; reason: "empty" | "invalid" | "not_https" | "has_path" };

/**
 * The address printed in every QR code: an https origin only (no path, query or
 * hash), lower-cased. `temporary` flags hosting-provider addresses
 * (`*.up.railway.app` …) that should not end up on printed wristbands.
 */
export function parsePrintBaseUrl(raw: string): BaseUrlResult {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "empty" };
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "not_https" };
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash || url.username || url.password) {
    return { ok: false, reason: "has_path" };
  }
  const host = url.hostname.toLowerCase();
  return { ok: true, origin: `https://${url.host.toLowerCase()}`, temporary: TEMPORARY_HOST.test(host) };
}

/** The text encoded in a code's QR (and printed under it as the URL). */
export function codeQrText(code: PrintableCode): string {
  return wristbandQrText(code.base_url, code.id);
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** `code,qr_text,batch` — one row per code, in the given order. CRLF line ends (what spreadsheet tools expect). */
export function buildCodesCsv(codes: readonly PrintableCode[]): string {
  const rows = [["code", "qr_text", "batch"].join(",")];
  for (const code of codes) rows.push([code.id, codeQrText(code), code.batch].map(csvCell).join(","));
  return rows.join("\r\n") + "\r\n";
}

/** A file-name-safe slug of the batch label. */
export function batchFileName(batch: string, extension: string): string {
  const slug = batch.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "wristbands";
  return `${slug}.${extension}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

type RenderSvg = (text: string, options: { ecc: "Q"; border: number }) => string;

/** The QR code for one code as a standalone SVG (black on white, 4-module quiet zone). */
export async function renderCodeQrSvg(code: PrintableCode, render?: RenderSvg): Promise<string> {
  const renderSVG = render ?? ((await import("uqr")).renderSVG as RenderSvg);
  return renderSVG(codeQrText(code), { ecc: "Q", border: 4 });
}

/**
 * A self-contained A4 print sheet: a grid of QR codes, each with its code printed
 * under it (staff can type it when a QR is damaged). Open it and print or "Save
 * as PDF". No scripts, no external assets.
 */
export async function buildPrintSheetHtml(
  codes: readonly PrintableCode[],
  options: { title: string; render?: RenderSvg },
): Promise<string> {
  const cells: string[] = [];
  for (const code of codes) {
    const svg = await renderCodeQrSvg(code, options.render);
    cells.push(`<figure>${svg}<figcaption>${escapeHtml(code.id)}</figcaption></figure>`);
  }
  const title = escapeHtml(options.title);
  const first = codes[0];
  const target = first ? escapeHtml(first.base_url.replace(/^https:\/\//, "")) : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #000; background: #fff; }
header { display: flex; justify-content: space-between; font-size: 10pt; margin: 0 0 4mm; }
main { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; }
figure { margin: 0; padding: 2mm; border: 0.2mm dashed #bbb; text-align: center; break-inside: avoid; page-break-inside: avoid; }
figure svg { display: block; width: 100%; height: auto; }
figcaption { font: 600 10pt ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0.08em; margin-top: 1mm; }
@media screen { body { padding: 10mm; max-width: 210mm; margin: 0 auto; } }
</style>
</head>
<body>
<header><strong>${title}</strong><span>${String(codes.length)} codes · ${target}</span></header>
<main>
${cells.join("\n")}
</main>
</body>
</html>
`;
}
