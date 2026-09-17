// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DiskFile } from "../../../shared/types.js";

const safeFetch = vi.hoisted(() => vi.fn());
vi.mock("../../../shared/safe-download.js", () => ({ safeFetch }));

import { buildFaviconIcoFile } from "../favicon-asset.js";

const DEFAULT_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xde, 0xad, 0xbe, 0xef]);

let root: string;
let exportDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "favicon-root-"));
  exportDir = mkdtempSync(join(tmpdir(), "favicon-export-"));
  mkdirSync(join(root, "public/branding"), { recursive: true });
  writeFileSync(join(root, "public/branding/sdc-favicon.png"), DEFAULT_BYTES);
  safeFetch.mockReset();
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(exportDir, { recursive: true, force: true });
});

function build(pageData: Record<string, unknown>, mediaFiles: DiskFile[] = []) {
  return buildFaviconIcoFile({ projectRoot: root, pageData, exportDir, mediaFiles });
}

describe("buildFaviconIcoFile", () => {
  it("downloads an absolute (R2) favicon URL and emits its bytes at public/favicon.ico", async () => {
    const remote = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    safeFetch.mockResolvedValue(new Response(new Uint8Array(remote), { status: 200 }));

    const { file, error } = await build({ favicon: "https://media.example.com/fav.png" });

    expect(safeFetch).toHaveBeenCalledWith(
      "https://media.example.com/fav.png",
      expect.objectContaining({ maxBytes: expect.any(Number), timeoutMs: expect.any(Number) }),
    );
    expect(error).toBeUndefined();
    expect(file.path).toBe("public/favicon.ico");
    expect(file.encoding).toBe("base64");
    expect(file.content).toBe(remote.toString("base64"));
  });

  it("copies bytes from an already-embedded /media favicon (no-R2 fallback)", async () => {
    const local = Buffer.from([0x11, 0x22, 0x33]);
    const diskPath = join(exportDir, "media", "fav_abc.png");
    mkdirSync(join(exportDir, "media"), { recursive: true });
    writeFileSync(diskPath, local);
    const mediaFiles: DiskFile[] = [
      { path: "public/media/fav_abc.png", diskPath, encoding: "binary", size: local.length },
    ];

    const { file, error } = await build({ favicon: "/media/fav_abc.png" }, mediaFiles);

    expect(safeFetch).not.toHaveBeenCalled();
    expect(error).toBeUndefined();
    expect(file.content).toBe(local.toString("base64"));
  });

  it("decodes a data: URI favicon", async () => {
    const raw = Buffer.from([0x55, 0x66, 0x77]);
    const { file, error } = await build({ favicon: `data:image/png;base64,${raw.toString("base64")}` });

    expect(safeFetch).not.toHaveBeenCalled();
    expect(error).toBeUndefined();
    expect(file.content).toBe(raw.toString("base64"));
  });

  it("uses the bundled SDC default when no favicon or logo is set", async () => {
    const { file, error } = await build({});

    expect(safeFetch).not.toHaveBeenCalled();
    expect(error).toBeUndefined();
    expect(file.path).toBe("public/favicon.ico");
    expect(file.content).toBe(DEFAULT_BYTES.toString("base64"));
  });

  it("falls back to the SDC default (non-fatal) when the download fails", async () => {
    safeFetch.mockRejectedValue(new Error("Destination is not publicly routable"));

    const { file, error } = await build({ favicon: "https://media.example.com/fav.png" });

    expect(file.content).toBe(DEFAULT_BYTES.toString("base64"));
    expect(error).toMatch(/fell back to the default/);
  });

  it("falls back to the SDC default when the remote responds non-2xx", async () => {
    safeFetch.mockResolvedValue(new Response(null, { status: 404 }));

    const { file, error } = await build({ favicon: "https://media.example.com/missing.png" });

    expect(file.content).toBe(DEFAULT_BYTES.toString("base64"));
    expect(error).toMatch(/HTTP 404/);
  });

  // Path-traversal containment. `favicon`/`logo` are unvalidated owner-controlled
  // strings (src/schemas/page.ts) that round-trip through hero_content and reach the
  // readFileSync sink here. A `..` payload MUST NOT read an arbitrary worker file (e.g.
  // /proc/self/environ, exfiltrating SUPABASE_SERVICE_ROLE_KEY into /favicon.ico) — it
  // is neutralized by normalizeFaviconPath's allowlist and readContained, so the result
  // is the bundled SDC default, never the traversed target, and never throws.
  const TRAVERSAL_CASES: Array<{ label: string; pageData: Record<string, unknown> }> = [
    { label: 'favicon="../../../../etc/passwd"', pageData: { favicon: "../../../../etc/passwd" } },
    { label: 'favicon="/../../proc/self/environ"', pageData: { favicon: "/../../proc/self/environ" } },
    { label: 'logo="..%2f..%2fetc/passwd"', pageData: { logo: "..%2f..%2fetc/passwd" } },
  ];

  it.each(TRAVERSAL_CASES)(
    "does not read a traversal target ($label) — falls back to the SDC default",
    async ({ pageData }) => {
      // A distinctly-valued "secret" the traversal would reach if containment failed.
      const secret = Buffer.from([0xba, 0xdc, 0x0f, 0xfe]);
      writeFileSync(join(root, "secret.bin"), secret);

      const result = await build(pageData);

      expect(safeFetch).not.toHaveBeenCalled();
      expect(result.file.path).toBe("public/favicon.ico");
      // The emitted bytes are the bundled default — NOT the secret target.
      expect(result.file.content).toBe(DEFAULT_BYTES.toString("base64"));
      expect(result.file.content).not.toBe(secret.toString("base64"));
    },
  );
});
