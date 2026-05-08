import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Github, Check, X, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase/externalClient";

interface GitHubConfigPanelProps {
  repoName: string;
  onRepoNameChange: (name: string) => void;
}

export function GitHubConfigPanel({ repoName, onRepoNameChange }: GitHubConfigPanelProps) {
  const [localRepoName, setLocalRepoName] = useState(repoName);
  const [repoExists, setRepoExists] = useState<boolean | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    setLocalRepoName(repoName);
  }, [repoName]);

  // Check if repository exists when repoName changes
  useEffect(() => {
    if (!repoName) {
      setRepoExists(null);
      return;
    }

    const checkRepo = async () => {
      setIsChecking(true);
      try {
        // Get current session token for auth
        const { data: { session } } = await supabase.auth.getSession();
        
        const response = await fetch('/api/check-repo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({ repoName }),
        });
        
        if (response.ok) {
          const data = await response.json();
          setRepoExists(data?.exists ?? false);
        } else {
          console.error('Error checking repo:', response.statusText);
          setRepoExists(false);
        }
      } catch (err) {
        console.error('Failed to check repo:', err);
        setRepoExists(false);
      } finally {
        setIsChecking(false);
      }
    };

    const debounceTimer = setTimeout(checkRepo, 500);
    return () => clearTimeout(debounceTimer);
  }, [repoName]);

  const handleBlur = () => {
    onRepoNameChange(localRepoName.trim());
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      onRepoNameChange(localRepoName.trim());
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Github className="h-4 w-4 text-muted-foreground" />
        <h4 className="text-sm font-medium">GitHub Repository</h4>
        {repoName && (
          <div className="ml-auto">
            {isChecking ? (
              <Loader2 className="h-3.5 w-3.5 text-muted-foreground animate-spin" />
            ) : repoExists ? (
              <Check className="h-3.5 w-3.5 text-green-500" />
            ) : (
              <X className="h-3.5 w-3.5 text-destructive" />
            )}
          </div>
        )}
      </div>
      
      <p className="text-xs text-muted-foreground">
        Configure the repository where your website will be published. Changes are pushed when you click "Publish Changes".
      </p>

      <div className="space-y-2">
        <Label htmlFor="github-repo-name" className="text-xs">
          Repository Name
        </Label>
        <Input
          id="github-repo-name"
          value={localRepoName}
          onChange={(e) => setLocalRepoName(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          placeholder="my-website"
          className="h-8 text-sm"
        />
      </div>
    </div>
  );
}
