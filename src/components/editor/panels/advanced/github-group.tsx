/**
 * @file github-group.tsx
 * @description Builds AdvancedPanel's "GitHub" PanelGroup (repository name field
 * with a debounced existence-check badge). Returned as a plain `<PanelGroup>`
 * element for the same reason as `import-group.tsx` (see its header comment).
 */
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GitBranch } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { githubSummary } from "@/lib/editor/panel-summaries";
import type { Page } from "@/types";
import type { GithubRepoStatus } from "./use-github-repo-status";

export function buildGithubGroup(
  page: Page,
  updatePage: (updates: Partial<Page>) => void,
  repoStatus: GithubRepoStatus,
  persistRepository?: (name: string) => void,
  repositoryError?: string | null,
  retryRepository?: () => void,
  revertRepository?: () => void,
) {
  return (
    <PanelGroup
      key="github"
      title="GitHub"
      summary={githubSummary(page)}
      icon={GitBranch}
      badge={
        repoStatus === "exists"
          ? { label: "REPO FOUND", tone: "success" }
          : repoStatus === "missing"
            ? { label: "NOT FOUND", tone: "danger" }
            : undefined
      }
    >
      <FieldRow
        label="Repository name"
        htmlFor="github-repo"
        error={repositoryError ?? undefined}
        action={repositoryError ? (
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="xs" onClick={retryRepository}>Retry</Button>
            <Button type="button" variant="ghost" size="xs" onClick={revertRepository}>Revert</Button>
          </div>
        ) : undefined}
        help={
          repoStatus === "unavailable"
            ? "Repository check is unavailable. Try again shortly; this does not mean the repository is missing."
            : repoStatus === "missing"
            ? "Repository not found under the connected GitHub account — create it on GitHub first (it isn't created automatically)."
            : "The GitHub repository where your site will be published"
        }
      >
        <Input
          id="github-repo"
          value={page.github_repo_name ?? ""}
          onChange={(e) => { updatePage({ github_repo_name: e.target.value.trim() }); }}
          onBlur={(e) => { persistRepository?.(e.target.value.trim()); }}
          aria-invalid={repositoryError ? true : undefined}
          placeholder="my-dance-website"
        />
      </FieldRow>
    </PanelGroup>
  );
}
