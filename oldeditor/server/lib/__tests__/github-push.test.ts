// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock github-auth module
vi.mock('../github-auth.js', () => ({
  getInstallationAccessToken: vi.fn().mockResolvedValue('mock-token'),
  getInstallationOwner: vi.fn().mockResolvedValue('test-owner'),
}));

// Mock fetch globally
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { pushToGitHub } from '../github-push';

const makeFiles = (count = 1) =>
  Array.from({ length: count }, (_, i) => ({
    path: `file${i}.html`,
    content: `<h1>Page ${i}</h1>`,
    encoding: 'utf8' as const,
  }));

describe('github-push', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_APP_ID = 'app-123';
    process.env.GITHUB_APP_PRIVATE_KEY = 'pk-test';
    process.env.GITHUB_APP_INSTALLATION_ID = 'inst-456';
  });

  it('returns error when no files provided', async () => {
    const result = await pushToGitHub({ files: [], repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('No files');
  });

  it('returns error when no repoName provided', async () => {
    const result = await pushToGitHub({ files: makeFiles(), repoName: '' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('No repoName');
  });

  it('returns error when GitHub App credentials missing', async () => {
    delete process.env.GITHUB_APP_ID;
    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('not configured');
  });

  it('creates repo when it does not exist', async () => {
    // checkRepoExists → 404
    mockFetch.mockResolvedValueOnce({ status: 404 });
    // createRepository → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ full_name: 'test-owner/test-repo' }),
    });
    // getBranch → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha-123' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha-1' }),
    });
    // createTree → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha-1' }),
    });
    // createCommit → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'commit-sha-1' }),
    });
    // updateBranchRef → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const result = await pushToGitHub({
      files: makeFiles(),
      repoName: 'test-repo',
      pageTitle: 'My Page',
    });

    expect(result.success).toBe(true);
    expect(result.commitSha).toBe('commit-sha-1');
    expect(result.repoUrl).toContain('test-owner/test-repo');
    expect(result.fileCount).toBe(1);
    // Verify createRepository was called (2nd fetch call)
    expect(mockFetch.mock.calls[1][0]).toBe('https://api.github.com/user/repos');
  });

  it('pushes to existing repo successfully', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    // createTree → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    // createCommit → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'final-commit-sha' }),
    });
    // updateBranchRef → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const result = await pushToGitHub({
      files: makeFiles(),
      repoName: 'existing-repo',
      commitMessage: 'Custom commit message',
    });

    expect(result.success).toBe(true);
    expect(result.commitSha).toBe('final-commit-sha');
    expect(result.commitUrl).toContain('final-commit-sha');
    expect(result.fileCount).toBe(1);
  });

  it('returns error when branch fetch fails', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch → fail
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: 'Branch not found' }),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Branch not found');
  });

  it('returns error when blob creation fails', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → fail
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Server Error',
      headers: { get: () => null },
      json: async () => ({ message: 'Blob creation failed' }),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Blob creation failed');
  });

  it('returns error when tree creation fails with non-retryable status', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    // createTree → fail with 400 (non-retryable by createTree's own loop)
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      headers: { get: () => null },
      json: async () => ({ message: 'Tree creation failed' }),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Tree creation failed');
  });

  it('retries createTree on 422 and succeeds', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    // createTree attempt 1 → 422 (retryable)
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      statusText: 'Unprocessable Entity',
      headers: { get: () => null },
      json: async () => ({ message: 'Server Error' }),
      text: async () => 'Server Error',
    });
    // createTree attempt 2 → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    // createCommit → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'commit-sha' }),
    });
    // updateBranchRef → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(true);
    expect(result.commitSha).toBe('commit-sha');
  }, 30_000);

  it('retries createTree on 500 and eventually fails', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → success
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });

    // createTree: all attempts fail with 500
    // fetchWithRetry retries 3 times per attempt, createTree retries 3+1=4 times
    // So we need many 500 responses
    for (let i = 0; i < 16; i++) {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: { get: () => null },
        json: async () => ({ message: 'Server Error' }),
        text: async () => 'Server Error',
      });
    }

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Server Error');
  }, 120_000);

  it('returns error when commit creation fails', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'ps' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'bs' }),
    });
    // createTree
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'ts' }),
    });
    // createCommit → fail
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Error',
      headers: { get: () => null },
      json: async () => ({ message: 'Commit failed' }),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Commit failed');
  });

  it('returns error when ref update fails', async () => {
    // checkRepoExists → 200
    mockFetch.mockResolvedValueOnce({ status: 200 });
    // getBranch
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'ps' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'bs' }),
    });
    // createTree
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'ts' }),
    });
    // createCommit
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'cs' }),
    });
    // updateBranchRef → fail
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: 'Ref update failed' }),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Ref update failed');
  });

  it('returns error when repo creation fails', async () => {
    // checkRepoExists → 404
    mockFetch.mockResolvedValueOnce({ status: 404 });
    // createRepository → fail
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: 'Repo creation denied' }),
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Repo creation denied');
  });

  it('uses default branch "main" when not specified', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'ps' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ sha: 'bs' }) });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ sha: 'ts' }) });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ sha: 'cs' }) });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    // getBranch call should contain "main"
    expect(mockFetch.mock.calls[1][0]).toContain('/branches/main');
  });

  // Coverage: blob returns no sha
  it('returns error when blob creation returns no sha', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs → ok but no sha
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}), // no sha field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('no sha for blob');
  });

  // Coverage: tree returns no sha
  it('returns error when tree creation returns no sha', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    // createTree → ok but no sha
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}), // no sha field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('no sha for tree');
  });

  // Coverage: commit returns no sha
  it('returns error when commit creation returns no sha', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    // createCommit → ok but no sha
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}), // no sha field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('no sha for commit');
  });

  // Coverage: base64 encoding for files
  it('handles files with base64 encoding', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'commit-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const result = await pushToGitHub({
      files: [{ path: 'image.png', content: 'base64data', encoding: 'base64' as const }],
      repoName: 'test-repo',
    });

    expect(result.success).toBe(true);
    // Verify the blob creation call used base64 encoding
    const blobCall = mockFetch.mock.calls.find((call: any) =>
      typeof call[0] === 'string' && call[0].includes('/git/blobs'),
    );
    expect(blobCall).toBeDefined();
    const blobBody = JSON.parse(blobCall![1].body);
    expect(blobBody.encoding).toBe('base64');
  });

  // Coverage: non-Error thrown inside try/catch
  it('handles non-Error thrown during push', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    // createBlobs throws a string
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Error',
      headers: { get: () => null },
      json: async () => { throw 'non-error-thrown'; },
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
  });

  // Coverage: createRepository pageTitle fallback to repoName
  it('uses repoName as fallback when pageTitle is not provided', async () => {
    mockFetch.mockResolvedValueOnce({ status: 404 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ full_name: 'test-owner/test-repo' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'commit-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const result = await pushToGitHub({
      files: makeFiles(),
      repoName: 'test-repo',
      // pageTitle intentionally omitted
    });

    expect(result.success).toBe(true);
    // Verify createRepository call used repoName as description fallback
    const createRepoCall = mockFetch.mock.calls[1];
    const body = JSON.parse(createRepoCall[1].body);
    expect(body.description).toContain('test-repo');
  });

  // Coverage: createRepository error response with no message field (|| fallback)
  it('returns fallback error when repo creation response has no message', async () => {
    mockFetch.mockResolvedValueOnce({ status: 404 });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}), // no message field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to create repository');
  });

  // Coverage: getBranch error response with no message field (|| fallback)
  it('returns fallback error when branch fetch response has no message', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}), // no message field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to fetch branch');
  });

  // Coverage: createBlobs error with no message, falls back to statusText
  it('returns statusText when blob creation error has no message', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Internal Server Error',
      headers: { get: () => null },
      json: async () => ({}), // no message field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Internal Server Error');
  });

  // Coverage: createTree error with no message, falls back to statusText
  it('returns statusText when tree creation error has no message', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    // createTree fails with 400 (non-retryable) and no message
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Gateway',
      headers: { get: () => null },
      json: async () => ({}), // no message field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Bad Gateway');
  });

  // Coverage: createCommit error with no message, falls back to statusText
  it('returns statusText when commit creation error has no message', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Gateway Timeout',
      headers: { get: () => null },
      json: async () => ({}), // no message field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Gateway Timeout');
  });

  // Coverage: updateBranchRef error with no message (|| fallback)
  it('returns fallback error when ref update response has no message', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'ps' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'bs' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'ts' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'cs' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}), // no message field
    });

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to update branch');
  });

  // Coverage: catch block with non-Error value (String(error) branch)
  it('handles non-Error value thrown in main catch block', async () => {
    const { getInstallationAccessToken } = await import('../github-auth.js');
    vi.mocked(getInstallationAccessToken).mockRejectedValueOnce('string-token-error');

    const result = await pushToGitHub({ files: makeFiles(), repoName: 'test-repo' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('string-token-error');
  });

  // Coverage: file.encoding fallback (|| "utf-8") in createBlobs
  it('handles files with no encoding (falls back to utf-8)', async () => {
    mockFetch.mockResolvedValueOnce({ status: 200 });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ commit: { sha: 'parent-sha' } }),
    });
    // getExistingTree → fail (uploads all files)
    mockFetch.mockResolvedValueOnce({ ok: false });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'blob-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'tree-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ sha: 'commit-sha' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const result = await pushToGitHub({
      files: [{ path: 'test.html', content: '<h1>Test</h1>', encoding: '' as any }],
      repoName: 'test-repo',
    });

    expect(result.success).toBe(true);
    // Verify the blob creation call used utf-8 fallback
    const blobCall = mockFetch.mock.calls.find((call: any) =>
      typeof call[0] === 'string' && call[0].includes('/git/blobs'),
    );
    expect(blobCall).toBeDefined();
    const blobBody = JSON.parse(blobCall![1].body);
    expect(blobBody.encoding).toBe('utf-8');
  });

  // Pre-flight file count validation
  it('rejects push when file count exceeds tree entry limit', async () => {
    const result = await pushToGitHub({
      files: makeFiles(5001),
      repoName: 'test-repo',
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Too many files');
    expect(result.error).toContain('5001');
    expect(result.fileCount).toBe(5001);
    // Should not call fetch at all
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // fileCount is included in error results
  it('includes fileCount in error results from catch block', async () => {
    const { getInstallationAccessToken } = await import('../github-auth.js');
    vi.mocked(getInstallationAccessToken).mockRejectedValueOnce(new Error('token failure'));

    const result = await pushToGitHub({
      files: makeFiles(3),
      repoName: 'test-repo',
    });
    expect(result.success).toBe(false);
    expect(result.fileCount).toBe(3);
  });
});
