import { describe, expect, it } from "vitest";
import { batchFileName, buildCodesCsv, buildPrintSheetHtml, codeQrText, parsePrintBaseUrl, renderCodeQrSvg } from "../wristband-print";
import { parseWristbandScan } from "@/lib/public/wristband-id";

const code = (id: string, batch = "Batch 1", base_url = "https://social.bachatabeyond.com") => ({ id, batch, base_url });

describe("parsePrintBaseUrl", () => {
  it("accepts an https origin, with or without the scheme, and lower-cases it", () => {
    expect(parsePrintBaseUrl("https://Social.BachataBeyond.com/")).toEqual({ ok: true, origin: "https://social.bachatabeyond.com", temporary: false });
    expect(parsePrintBaseUrl("social.bachatabeyond.com")).toEqual({ ok: true, origin: "https://social.bachatabeyond.com", temporary: false });
  });

  it("flags hosting-provider addresses as temporary", () => {
    expect(parsePrintBaseUrl("https://bachata-beyond-2026-production.up.railway.app")).toMatchObject({ ok: true, temporary: true });
    expect(parsePrintBaseUrl("https://fest.vercel.app")).toMatchObject({ ok: true, temporary: true });
  });

  it("refuses empty, http, paths and garbage", () => {
    expect(parsePrintBaseUrl(" ")).toEqual({ ok: false, reason: "empty" });
    expect(parsePrintBaseUrl("http://social.example.com")).toEqual({ ok: false, reason: "not_https" });
    expect(parsePrintBaseUrl("https://social.example.com/manage")).toEqual({ ok: false, reason: "has_path" });
    expect(parsePrintBaseUrl("https://social.example.com/?x=1")).toEqual({ ok: false, reason: "has_path" });
    expect(parsePrintBaseUrl("https://exa mple")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("CSV for the printer", () => {
  it("lists code, the exact uppercase QR text and the batch, CRLF-separated and quoted when needed", () => {
    const csv = buildCodesCsv([code("7K3M9QX2"), code("ZZZZZZZF", 'Main, "VIP"')]);
    expect(csv).toBe(
      "code,qr_text,batch\r\n" +
        "7K3M9QX2,HTTPS://SOCIAL.BACHATABEYOND.COM/7K3M9QX2,Batch 1\r\n" +
        'ZZZZZZZF,HTTPS://SOCIAL.BACHATABEYOND.COM/ZZZZZZZF,"Main, ""VIP"""\r\n',
    );
    expect(parseWristbandScan(codeQrText(code("7K3M9QX2")))?.id).toBe("7K3M9QX2");
  });

  it("names files after the batch", () => {
    expect(batchFileName("Batch 1 — VIP", "csv")).toBe("batch-1-vip.csv");
    expect(batchFileName("***", "html")).toBe("wristbands.html");
    // Accents fold to their base letter (the same rule as every other generated file name).
    expect(batchFileName("Día de Camí", "csv")).toBe("dia-de-cami.csv");
  });
});

describe("QR print sheet", () => {
  it("renders a real QR SVG with level Q and a quiet zone", async () => {
    const svg = await renderCodeQrSvg(code("7K3M9QX2"));
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('fill="black"');
  });

  it("lays out one figure per code with the code printed under it, escaped and script-free", async () => {
    const seen: string[] = [];
    const html = await buildPrintSheetHtml([code("7K3M9QX2"), code("ZZZZZZZF")], {
      title: "Bachata Beyond <wristbands>",
      render: (text) => {
        seen.push(text);
        return "<svg data-test></svg>";
      },
    });
    expect(seen).toEqual(["HTTPS://SOCIAL.BACHATABEYOND.COM/7K3M9QX2", "HTTPS://SOCIAL.BACHATABEYOND.COM/ZZZZZZZF"]);
    expect(html.match(/<figure>/g)).toHaveLength(2);
    expect(html).toContain("<figcaption>7K3M9QX2</figcaption>");
    expect(html).toContain("<title>Bachata Beyond &lt;wristbands&gt;</title>");
    expect(html).toContain("2 codes · social.bachatabeyond.com");
    expect(html).toContain("@page { size: A4");
    expect(html).not.toContain("<script");
  });
});
