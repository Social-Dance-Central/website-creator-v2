// @vitest-environment node
import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { buildManifest, buildPwaFiles, buildServiceWorker, resolvePwaConfig } from "../pwa-assets.js";

const ctx = { projectRoot: process.cwd(), exportDir: "/tmp/does-not-matter", mediaFiles: [] };

async function pngDataUri(size = 64): Promise<string> {
  const buf = await sharp({ create: { width: size, height: size, channels: 4, background: "#ff6a29" } }).png().toBuffer();
  return `data:image/png;base64,${buf.toString("base64")}`;
}

describe("pwa-assets", () => {
  it("does nothing for regular websites", async () => {
    const result = await buildPwaFiles({ ...ctx, pageData: { title: "Site" } });
    expect(result.files).toEqual([]);
  });

  it("resolves names and colours with fallbacks", () => {
    expect(resolvePwaConfig({ title: "<b>Bachata</b> Beyond 2026", color_background: "#080B17" })).toEqual({
      name: "Bachata Beyond 2026",
      shortName: "Bachata Beyo",
      themeColor: "#080B17",
      backgroundColor: "#080B17",
      iconRef: undefined,
    });
    expect(resolvePwaConfig({ app_name: "BB26", app_short_name: "BB", app_theme_color: "#111111", logo: "/media/logo.png" }))
      .toMatchObject({ name: "BB26", shortName: "BB", themeColor: "#111111", iconRef: "/media/logo.png" });
  });

  it("writes a standalone manifest that lists icons only when they exist", () => {
    const config = resolvePwaConfig({ app_name: "BB26", color_background: "#080B17" });
    const withIcons = JSON.parse(buildManifest(config, true)) as { display: string; start_url: string; icons: { purpose: string }[] };
    expect(withIcons.display).toBe("standalone");
    expect(withIcons.start_url).toBe("/");
    expect(withIcons.icons.map((i) => i.purpose)).toEqual(["any", "any", "maskable"]);
    expect((JSON.parse(buildManifest(config, false)) as { icons: unknown[] }).icons).toEqual([]);
  });

  it("versions the service worker cache", () => {
    const sw = buildServiceWorker("abc123");
    expect(sw).toContain('const CACHE = "app-abc123";');
    expect(sw).toContain('request.mode === "navigate"');
  });

  it("emits manifest, worker and resized icons for an app", async () => {
    const result = await buildPwaFiles({
      ...ctx,
      version: "v1",
      pageData: { app_mode: true, title: "BB26", color_background: "#080B17", app_icon: await pngDataUri() },
    });
    expect(result.error).toBeUndefined();
    const paths = result.files.map((f) => f.path);
    expect(paths).toEqual([
      "public/manifest.webmanifest",
      "public/sw.js",
      "public/app-icons/icon-192.png",
      "public/app-icons/icon-512.png",
      "public/app-icons/icon-maskable-512.png",
      "public/app-icons/apple-touch-icon.png",
    ]);
    const icon512 = result.files.find((f) => f.path.endsWith("icon-512.png"));
    const meta = await sharp(Buffer.from(icon512?.content ?? "", "base64")).metadata();
    expect([meta.width, meta.height]).toEqual([512, 512]);
  });

  it("still ships the manifest and worker when the icon is unusable", async () => {
    const result = await buildPwaFiles({
      ...ctx,
      pageData: { app_mode: true, title: "BB26", app_icon: "data:image/png;base64,bm90LWFuLWltYWdl" },
    });
    expect(result.files.map((f) => f.path)).toEqual(["public/manifest.webmanifest", "public/sw.js"]);
    expect(result.error).toMatch(/App icon could not be used/);
  });
});
