import { z } from "zod";

/** A repository name under the configured GitHub App installation owner. */
export const githubRepositoryNameSchema = z.string().trim()
  .regex(/^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/, "Invalid repository name");

/** Read only the admin-protected column from the raw full-page RPC response. */
export const exportPageRepositorySchema = z.object({
  page: z.object({ github_repo_name: githubRepositoryNameSchema }),
});
