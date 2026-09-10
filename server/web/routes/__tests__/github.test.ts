// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
    GITHUB_APP_ID: undefined,
    GITHUB_APP_PRIVATE_KEY: undefined,
    GITHUB_APP_INSTALLATION_ID: undefined,
  } as Record<string, string | undefined>,
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));

vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, _res: any, next: any) => {
    next();
  },
}));
vi.mock("../../middleware/rate-limit.js", () => ({
  repoProbeLimiter: (_req: any, _res: any, next: any) => next(),
  exportLimiter: (_req: any, _res: any, next: any) => next(),
  uploadLimiter: (_req: any, _res: any, next: any) => next(),
  formLimiter: (_req: any, _res: any, next: any) => next(),
  globalLimiter: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../../../shared/github-auth.js", () => ({
  getInstallationAccessToken: vi.fn(),
  getInstallationOwner: vi.fn(),
}));

import express from "express";
import request from "supertest";
import { githubRoutes } from "../github.js";
import { getInstallationAccessToken, getInstallationOwner } from "../../../shared/github-auth.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", githubRoutes);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn());
  envMock.GITHUB_APP_ID = undefined;
  envMock.GITHUB_APP_PRIVATE_KEY = undefined;
  envMock.GITHUB_APP_INSTALLATION_ID = undefined;
});

function setGithubEnv() {
  envMock.GITHUB_APP_ID = "id";
  envMock.GITHUB_APP_PRIVATE_KEY = "key";
  envMock.GITHUB_APP_INSTALLATION_ID = "inst";
}

describe("POST /check-repo", () => {
  it("400s when repoName is an empty string", async () => {
    const res = await request(makeApp())
      .post("/api/v1/check-repo")
      .send({ repoName: "" });

    expect(res.status).toBe(400);
  });

  it("returns not-configured when GitHub env vars are missing", async () => {
    const res = await request(makeApp())
      .post("/api/v1/check-repo")
      .send({ repoName: "myrepo" });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "GitHub not configured" });
  });

  it("returns exists:true when the repo fetch is ok", async () => {
    setGithubEnv();
    vi.mocked(getInstallationAccessToken).mockResolvedValue("token");
    vi.mocked(getInstallationOwner).mockResolvedValue("acme");
    vi.mocked(fetch).mockResolvedValue(new Response("{}"));

    const res = await request(makeApp())
      .post("/api/v1/check-repo")
      .send({ repoName: "myrepo" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ exists: true, owner: "acme" });
  });

  it("returns exists:false when the repo fetch is not ok", async () => {
    setGithubEnv();
    vi.mocked(getInstallationAccessToken).mockResolvedValue("token");
    vi.mocked(getInstallationOwner).mockResolvedValue("acme");
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 404 }));

    const res = await request(makeApp())
      .post("/api/v1/check-repo")
      .send({ repoName: "myrepo" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ exists: false, owner: "acme" });
  });

  it("returns exists:false with the error message when github-auth throws", async () => {
    setGithubEnv();
    vi.mocked(getInstallationAccessToken).mockRejectedValue(new Error("boom"));

    const res = await request(makeApp())
      .post("/api/v1/check-repo")
      .send({ repoName: "myrepo" });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Repository check unavailable. Please try again." });
  });
});
