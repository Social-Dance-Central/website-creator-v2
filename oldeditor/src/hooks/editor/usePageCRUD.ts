import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase/externalClient";
import { clearBackups } from "@/lib/autoBackupStorage";
import { toast } from "sonner";
import { Page } from "@/types/page";
import { getErrorMessage } from "@/lib/errorUtils";
import type { BackupEntry } from "@/lib/autoBackupStorage";
import { EDITOR_OWNED_FIELDS, normalizeForCompare, buildPageUpdatePayload } from "@/lib/pageFields";

interface UsePageCRUDProps {
  userId: string;
  setPage: (newPage: Page | ((prev: Page | null) => Page)) => void;
  setPageFromServer: (page: Page) => void;
  page: Page | null;
  recoverableBackup: BackupEntry | null;
  dismissRecovery: () => void;
}

export function usePageCRUD({
  userId,
  setPage,
  setPageFromServer,
  page,
  recoverableBackup,
  dismissRecovery,
}: UsePageCRUDProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const isLoadingPageRef = useRef(false);

  const loadPage = useCallback(async () => {
    if (isLoadingPageRef.current) return;
    isLoadingPageRef.current = true;
    try {
      // First, get the current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("Authentication required");
        setIsLoading(false);
        return;
      }

      // Check if user OWNS any page (not just has access to via RLS)
      const { data: ownedPages, error: ownedError } = await supabase
        .from("pages")
        .select("id")
        .eq("owner_id", user.id);

      if (ownedError) throw ownedError;

      // If user doesn't own any pages, create one for them
      if (!ownedPages || ownedPages.length === 0) {
        const defaultTitle = `${user.email?.split('@')[0] || 'My'} Website`;
        const { data: newPage, error: createError } = await supabase
          .from("pages")
          .insert({
            owner_id: user.id,
            title: defaultTitle,
            status: 'draft',
            sections: []
          })
          .select()
          .single();

        if (createError) {
          toast.error("Failed to create your page: " + getErrorMessage(createError));
          setIsLoading(false);
          return;
        }

        toast.success("Welcome! Your new page has been created.");
        setPageFromServer(newPage as unknown as Page);
        setIsLoading(false);
        return;
      }

      // Now load all pages user has access to (owned + collaborated via RLS)
      const { data: pages, error } = await supabase
        .from("pages")
        .select("*")
        .order("updated_at", { ascending: false });

      if (error) throw error;

      if (!pages || pages.length === 0) {
        // This shouldn't happen since we know they own at least one page
        toast.error("No pages found");
        setIsLoading(false);
        return;
      }

      // Prioritize owned pages over collaborated pages
      const ownedPage = pages.find(p => p.owner_id === user.id);
      const defaultPage = ownedPage || pages[0];

      setPageFromServer(defaultPage as unknown as Page);
    } catch (error: unknown) {
      toast.error("Failed to load page: " + getErrorMessage(error));
    } finally {
      setIsLoading(false);
      isLoadingPageRef.current = false;
    }
  }, [setPageFromServer]);

  useEffect(() => {
    loadPage();
  }, [loadPage, userId]);

  const loadPageById = useCallback(async (pageId: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("pages")
        .select("*")
        .eq("id", pageId)
        .single();

      if (error) {
        // RLS will block access if user doesn't own page and isn't admin
        toast.error("You don't have access to this page");
        setIsLoading(false);
        return false;
      }

      setPageFromServer(data as unknown as Page);
      setIsLoading(false);
      return true;
    } catch (error) {
      toast.error("Failed to load page: " + getErrorMessage(error));
      setIsLoading(false);
      return false;
    }
  }, [setPageFromServer]);

  const savePage = async () => {
    if (!page) return;
    
    setIsSaving(true);
    try {
      // Build payload from allowlisted fields only (exclude undefined values)
      const updatePayload = buildPageUpdatePayload(page as unknown as Record<string, unknown>);
      
      // Dev-only: Log the payload being sent
      if (import.meta.env.DEV) {
        console.log('[SAVE] Payload:', JSON.stringify(updatePayload, null, 2));
      }
      
      const { data, error } = await supabase
        .from("pages")
        .update(updatePayload)
        .eq("id", page.id)
        .select()
        .single();

      if (error) {
        // Dev-only: Log full error details
        if (import.meta.env.DEV) {
          console.error('[SAVE] Supabase error:', {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code,
          });
        }
        throw error;
      }
      
      // Dev-only: Log success response
      if (import.meta.env.DEV) {
        console.log('[SAVE] Success:', data);
      }
      
      // Sync local state with returned row and mark as clean
      setPageFromServer(data as unknown as Page);
      
      // DEV-ONLY: Post-save integrity check with fresh refetch
      if (import.meta.env.DEV) {
        const { data: fresh, error: refetchError } = await supabase
          .from("pages")
          .select("*")
          .eq("id", page.id)
          .single();
        
        if (refetchError) {
          console.warn('[PERSISTENCE] Failed to refetch for integrity check:', refetchError);
        } else if (fresh) {
          const droppedKeys: string[] = [];
          const changedKeys: string[] = [];
          
          for (const key of EDITOR_OWNED_FIELDS) {
            const sentVal = (page as Record<string, unknown>)[key];
            const freshVal = (fresh as Record<string, unknown>)[key];
            
            // Skip undefined values in payload (not sent)
            if (sentVal === undefined) continue;
            
            // Check if key exists in fresh data
            if (!(key in fresh)) {
              droppedKeys.push(key);
              continue;
            }
            
            // Use normalized comparison for dates
            const sentStr = normalizeForCompare(key, sentVal);
            const freshStr = normalizeForCompare(key, freshVal);
            
            if (sentStr !== freshStr) {
              changedKeys.push(key);
            }
          }
          
          if (droppedKeys.length > 0) {
            console.warn('[PERSISTENCE] ⚠️ Keys sent but not in fresh data:', droppedKeys);
          }
          
          if (changedKeys.length > 0) {
            console.warn('[PERSISTENCE] ⚠️ Values changed after save:', changedKeys);
            changedKeys.forEach(key => {
              console.log(`  ${key}:`, {
                sent: (page as Record<string, unknown>)[key],
                fresh: (fresh as Record<string, unknown>)[key]
              });
            });
          }
          
          if (droppedKeys.length === 0 && changedKeys.length === 0) {
            console.log('[PERSISTENCE] ✅ All editor fields persisted correctly');
          }
        }
      }
      
      toast.success("Changes saved!");
    } catch (error: unknown) {
      toast.error("Failed to save: " + getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreBackup = useCallback(() => {
    if (recoverableBackup && page) {
      setPage({
        ...page,
        sections: recoverableBackup.sections,
      });
      toast.success(`Restored ${recoverableBackup.sectionCount} sections from backup`);
      dismissRecovery();
    }
  }, [recoverableBackup, page, setPage, dismissRecovery]);

  const handleDiscardBackup = useCallback(() => {
    if (page?.id) {
      clearBackups(page.id);
    }
    dismissRecovery();
    toast.info("Backup discarded");
  }, [page?.id, dismissRecovery]);

  return {
    isLoading,
    isSaving,
    setIsSaving,
    savePage,
    loadPageById,
    handleRestoreBackup,
    handleDiscardBackup,
  };
}
