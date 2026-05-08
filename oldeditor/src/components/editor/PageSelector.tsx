import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase/externalClient";
import { useAdmin } from "@/contexts/AdminContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, Check } from "lucide-react";

interface PageSelectorProps {
  currentPageId: string | undefined;
  currentPageTitle: string;
  userId: string;
  onPageSelect: (pageId: string) => Promise<boolean>;
  hasUnsavedChanges: boolean;
}

interface PageCollaborator {
  role: string;
  user_id: string;
}

interface PageOption {
  id: string;
  title: string;
  owner_id: string;
  page_collaborators?: PageCollaborator[];
  userRole?: string;
}

export function PageSelector({
  currentPageId,
  currentPageTitle,
  userId,
  onPageSelect,
  hasUnsavedChanges,
}: PageSelectorProps) {
  const { isAdmin, isLoadingAdminStatus } = useAdmin();
  const [pages, setPages] = useState<PageOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadPages() {
      if (isLoadingAdminStatus) return;

      try {
        // RLS handles filtering: admins see all, non-admins see owned/collaborated pages
        const { data, error } = await supabase
          .from("pages")
          .select("id, title, owner_id, page_collaborators(role, user_id)")
          .order("title");
        
        if (error) {
          console.error("Failed to load pages for selector:", error);
          setPages([]);
        } else {
          // Map pages with user role - Owner takes precedence over Admin
          // Return null for pages with no explicit permission (not 'viewer')
          const pagesWithRole = (data || [])
            .map((page: PageOption) => {
              let userRole: string | null = null;
              // Owner takes precedence (even if user is also admin)
              if (page.owner_id === userId) {
                userRole = 'owner';
              } else if (isAdmin) {
                userRole = 'admin';
              } else {
                const collab = page.page_collaborators?.find(c => c.user_id === userId);
                userRole = collab?.role || null; // No default - null means no access
              }
              return { ...page, userRole };
            })
            // Filter out pages where user has no explicit role
            .filter((page): page is PageOption & { userRole: string } => page.userRole !== null);
          setPages(pagesWithRole);
        }
      } catch (error) {
        console.error("Failed to load pages:", error);
        setPages([]);
      } finally {
        setIsLoading(false);
      }
    }

    loadPages();
  }, [isAdmin, isLoadingAdminStatus, userId]);

  const handleSelect = async (pageId: string) => {
    if (pageId === currentPageId) return;

    if (hasUnsavedChanges) {
      const confirmed = window.confirm(
        "You have unsaved changes. Are you sure you want to switch pages?"
      );
      if (!confirmed) return;
    }

    await onPageSelect(pageId);
  };

  const getRoleBadgeClassName = (role: string) => {
    switch (role) {
      case 'owner':
        return 'bg-[#1B62F3] text-white border-transparent hover:bg-[#1B62F3]/90';
      case 'admin':
        return 'bg-[#E992F0] text-white border-transparent hover:bg-[#E992F0]/90';
      case 'editor':
        return 'bg-[#37DBE0] text-white border-transparent hover:bg-[#37DBE0]/90';
      default:
        return 'bg-transparent border-gray-400 text-gray-700';
    }
  };

  const formatRole = (role: string) => {
    return role.charAt(0).toUpperCase() + role.slice(1);
  };

  const currentPage = pages.find(p => p.id === currentPageId);

  // Still loading or only one page: render plain title (no dropdown needed)
  if (isLoading || isLoadingAdminStatus || pages.length <= 1) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="font-heading font-semibold text-sm sm:text-lg truncate">
          {currentPageTitle || "Untitled"}
        </h1>
        {currentPage?.userRole && (
          <Badge variant="outline" className={`shrink-0 ${getRoleBadgeClassName(currentPage.userRole)}`}>
            {formatRole(currentPage.userRole)}
          </Badge>
        )}
      </div>
    );
  }

  // Admin with pages loaded: render title as dropdown
  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="group flex items-center gap-1 font-heading font-semibold text-sm sm:text-lg truncate hover:text-foreground/80 transition-colors focus:outline-none focus-visible:underline">
            <span className="truncate">{currentPageTitle || "Untitled"}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50 group-hover:opacity-70 transition-opacity" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[200px] max-h-[300px] overflow-y-auto">
          {pages.map((page) => (
            <DropdownMenuItem
              key={page.id}
              onClick={() => handleSelect(page.id)}
              className="flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="truncate flex-1">
                {page.title || "Untitled"}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge variant="outline" className={`text-xs px-1.5 py-0 ${getRoleBadgeClassName(page.userRole || 'viewer')}`}>
                  {formatRole(page.userRole || 'viewer')}
                </Badge>
                {page.id === currentPageId && (
                  <Check className="h-4 w-4 text-primary" />
                )}
              </div>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {currentPage?.userRole && (
        <Badge variant="outline" className={`shrink-0 hidden xs:inline-flex ${getRoleBadgeClassName(currentPage.userRole)}`}>
          {formatRole(currentPage.userRole)}
        </Badge>
      )}
    </div>
  );
}
