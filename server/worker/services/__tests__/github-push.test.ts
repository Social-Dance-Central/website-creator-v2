// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pushToGitHub, summarizeGitError, type ExportFile } from "../github-push.js";

// These tests drive the REAL git binary against a local `file://` bare repo —
// no network, no mocks — so they exercise the actual clone→replace→commit→push
// orchestration end to end. `remoteUrl` overrides the github.com URL for tests.

let scratch: string;
let bareDir: string;
let bareUrl: string;

/** Run git with an isolated, deterministic identity/config. */
function git(args: string[], cwd: string): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf-8",
    env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      HOME: scratch,
      GIT_AUTHOR_NAME: "Seed",
      GIT_AUTHOR_EMAIL: "seed@example.com",
      GIT_COMMITTER_NAME: "Seed",
      GIT_COMMITTER_EMAIL: "seed@example.com",
    },
  });
}

/** Clone the bare repo to a fresh dir and return its path (to inspect pushed content). */
function checkout(): string {
  const dir = mkdtempSync(join(scratch, "verify-"));
  git(["clone", "--branch", "main", bareUrl, dir], scratch);
  return dir;
}

function makeFiles(files: Record<string, string>): ExportFile[] {
  return Object.entries(files).map(([path, content]) => ({ path, content, encoding: "utf-8" as const }));
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "gh-push-test-"));
  bareDir = join(scratch, "remote.git");
  bareUrl = `file://${bareDir}`;
  mkdirSync(bareDir, { recursive: true });
  git(["init", "--bare", bareDir], scratch);

  // Seed an initial commit on `main` so the branch exists to clone.
  const seed = join(scratch, "seed");
  mkdirSync(seed, { recursive: true });
  git(["init", seed], scratch);
  git(["checkout", "-b", "main"], seed);
  writeFileSync(join(seed, "README.md"), "seed\n");
  git(["add", "-A"], seed);
  git(["commit", "-m", "seed"], seed);
  git(["remote", "add", "origin", bareUrl], seed);
  git(["push", "origin", "main"], seed);
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("pushToGitHub (git packfile push)", () => {
  it("pushes generated files as a new commit and replaces prior content", async () => {
    const result = await pushToGitHub({
      files: makeFiles({ "index.html": "<h1>hi</h1>", "src/data.js": "export const x = 1;" }),
      repoName: "repo",
      owner: "owner",
      token: "unused-for-file-remote",
      remoteUrl: bareUrl,
      branch: "main",
    });

    expect(result.success).toBe(true);
    expect(result.commitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(result.commitUrl).toBe(`https://github.com/owner/repo/commit/${String(result.commitSha)}`);
    expect(result.repoUrl).toBe("https://github.com/owner/repo");

    const work = checkout();
    expect(readFileSync(join(work, "index.html"), "utf-8")).toBe("<h1>hi</h1>");
    expect(readFileSync(join(work, "src/data.js"), "utf-8")).toBe("export const x = 1;");
    // Full replacement: the seed README is gone.
    expect(existsSync(join(work, "README.md"))).toBe(false);
  });

  it("is a no-op (no new commit) when content already matches the branch", async () => {
    const files = makeFiles({ "index.html": "<h1>hi</h1>" });
    const first = await pushToGitHub({ files, repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl });
    expect(first.success).toBe(true);

    const second = await pushToGitHub({ files, repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl });
    expect(second.success).toBe(true);
    // Same commit — nothing was pushed the second time.
    expect(second.commitSha).toBe(first.commitSha);

    const work = checkout();
    const count = git(["rev-list", "--count", "HEAD"], work).trim();
    expect(count).toBe("2"); // seed + first push only
  });

  it("removes files that are no longer generated", async () => {
    await pushToGitHub({
      files: makeFiles({ "index.html": "a", "old.html": "b" }),
      repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl,
    });
    await pushToGitHub({
      files: makeFiles({ "index.html": "a" }),
      repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl,
    });

    const work = checkout();
    expect(existsSync(join(work, "index.html"))).toBe(true);
    expect(existsSync(join(work, "old.html"))).toBe(false);
  });

  it("writes base64-encoded files as decoded binary", async () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // PNG magic
    const result = await pushToGitHub({
      files: [{ path: "img/logo.png", content: bytes.toString("base64"), encoding: "base64" }],
      repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl,
    });
    expect(result.success).toBe(true);

    const work = checkout();
    expect(readFileSync(join(work, "img/logo.png")).equals(bytes)).toBe(true);
  });

  it("returns success:false when no files are provided", async () => {
    const result = await pushToGitHub({ files: [], repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No files/);
  });

  it("fails (retryable) when the target branch does not exist", async () => {
    const result = await pushToGitHub({
      files: makeFiles({ "index.html": "hi" }),
      repoName: "repo", owner: "owner", token: "t", remoteUrl: bareUrl, branch: "does-not-exist",
    });
    expect(result.success).toBe(false);
  });

  it("never leaks the token into the returned error on failure", async () => {
    const secret = "ghs_SUPERSECRETTOKEN123";
    const result = await pushToGitHub({
      files: makeFiles({ "index.html": "hi" }),
      repoName: "repo", owner: "owner", token: secret, remoteUrl: bareUrl, branch: "does-not-exist",
    });
    expect(result.success).toBe(false);
    expect(result.error ?? "").not.toContain(secret);
  });

  it("surfaces git's real fatal: reason (not just 'Command failed') on failure", async () => {
    const result = await pushToGitHub({
      files: makeFiles({ "index.html": "hi" }),
      // A realistic multi-char token so redaction doesn't nuke every "t" in the message.
      repoName: "repo", owner: "owner", token: "ghs_realistictoken", remoteUrl: bareUrl, branch: "does-not-exist",
    });
    expect(result.success).toBe(false);
    // The distilled error carries git's own diagnostic, not the opaque wrapper.
    expect(result.error ?? "").toMatch(/fatal:/i);
    expect(result.error ?? "").toMatch(/does-not-exist/);
  });
});

describe("summarizeGitError", () => {
  it("extracts git's remote:/fatal: reason buried under GIT_CURL_VERBOSE trace", () => {
    // Mimic a real push failure: verbose curl trace, with the actual permission
    // reason at the very end (the part Sentry would otherwise truncate away).
    const trace = Array.from(
      { length: 60 },
      (_, i) => `13:25:44.${String(i).padStart(6, "0")} http.c:725  == Info: h2h3 [:method: GET]`,
    ).join("\n");
    const err = Object.assign(new Error("Command failed: git push origin HEAD:main\n" + trace), {
      code: 128,
      stderr:
        trace +
        "\nremote: Permission to Social-Dance-Central/repo.git denied to app/foo." +
        "\nfatal: unable to access 'https://github.com/Social-Dance-Central/repo.git/': The requested URL returned error: 403",
      stdout: "",
    });

    const summary = summarizeGitError(err);
    expect(summary).toMatch(/remote: Permission to .+ denied/);
    expect(summary).toMatch(/returned error: 403/);
    expect(summary).toMatch(/git exited with code 128/);
    // The verbose curl handshake is dropped.
    expect(summary).not.toContain("== Info:");
    // Bounded so it survives Sentry truncation.
    expect(summary.length).toBeLessThanOrEqual(2000);
  });

  it("falls back to the message tail when there is no recognizable git diagnostic", () => {
    const err = Object.assign(new Error("boom"), { code: 1, stderr: "some noise with no keywords", stdout: "" });
    const summary = summarizeGitError(err);
    // No remote:/fatal: line to extract → keep the raw message (with exit code).
    expect(summary).toMatch(/git exited with code 1/);
    expect(summary).toContain("boom");
  });
});
