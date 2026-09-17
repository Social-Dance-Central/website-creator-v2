// @vitest-environment node
import { describe, it, expect } from "vitest";

import { isPermanentGitPushError } from "../job-errors.js";

describe("isPermanentGitPushError", () => {
  it("classifies App/permission and auth failures as permanent", () => {
    const permanent = [
      "remote: Permission to Social-Dance-Central/repo.git denied to app/foo.",
      "fatal: unable to access 'https://github.com/o/r.git/': The requested URL returned error: 403",
      "error: 403 Forbidden",
      "remote: Repository not found.",
      "fatal: repository 'https://github.com/o/r.git/' not found",
      "fatal: Authentication failed for 'https://github.com/o/r.git/'",
      "remote: Invalid username or password.",
    ];
    for (const msg of permanent) {
      expect(isPermanentGitPushError(msg), msg).toBe(true);
    }
  });

  it("keeps transient failures retryable (non-fast-forward, 5xx, timeout, missing branch)", () => {
    const transient = [
      " ! [rejected]        HEAD -> main (fetch first)\nerror: failed to push some refs",
      "hint: Updates were rejected because the remote contains work that you do not have",
      "fatal: unable to access 'https://github.com/o/r.git/': The requested URL returned error: 503",
      "fatal: unable to access 'https://github.com/o/r.git/': Failed to connect to github.com port 443: Connection timed out",
      "fatal: Remote branch does-not-exist not found in upstream origin",
      "git exited with code 1\nboom",
    ];
    for (const msg of transient) {
      expect(isPermanentGitPushError(msg), msg).toBe(false);
    }
  });
});
