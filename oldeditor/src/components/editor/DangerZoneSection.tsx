import { Card } from "@/components/ui/card";
import { GitHubConfigPanel } from "./GitHubConfigPanel";
import type { Page } from "@/types/page";

interface DangerZoneSectionProps {
  page: Page;
  setPage: (page: Page) => void;
}

export function DangerZoneSection({ page, setPage }: DangerZoneSectionProps) {
  const handleRepoNameChange = (name: string) => {
    setPage({ ...page, github_repo_name: name || undefined });
  };

  return (
    <Card className="p-4 space-y-4 border-destructive/30">
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Advanced settings that affect external services.
        </p>
        
        <GitHubConfigPanel
          repoName={page.github_repo_name || ""}
          onRepoNameChange={handleRepoNameChange}
        />
      </div>
    </Card>
  );
}
