/**
 * @file use-collaborators.ts
 * @description Collaborator management (owner-only panel). Lists the page's
 * collaborators and lets the owner share the page with another registered account
 * as a viewer (read-only) or editor (can edit/save), change a collaborator's role,
 * or remove them. Adding resolves the email via the owner-only `add_collaborator`
 * RPC (the browser cannot read auth.users itself); role changes and removals are
 * direct-table mutations allowed to the owner under RLS. Modelled on
 * `use-ownership-transfer.ts`.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { logger } from "@/lib/logger";
import {
  listCollaborators,
  addCollaborator,
  removeCollaborator,
  updateCollaboratorRole,
  type Collaborator,
} from "@/lib/supabase/queries";

/** Roles this panel can assign. Existing rows may carry owner/admin (rare, from
 *  seed data or other flows); those are shown read-only by the group. */
export type CollaboratorRole = "viewer" | "editor";

export function useCollaborators(pageId: string) {
  const { t } = useTranslation("editor");
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<CollaboratorRole>("editor");
  const [adding, setAdding] = useState(false);

  // Imperative refresh after a mutation. The mount effect below owns the
  // cancel-guarded initial load; this one just re-pulls the current list. Both
  // read paths need a `.catch` (C-LOW): an unhandled rejection here previously
  // left the list silently stale/empty with no error surfaced.
  const reload = useCallback((): void => {
    setLoadError(null);
    void listCollaborators(pageId)
      .then(setCollaborators)
      .catch((err: unknown) => {
        logger.error("Failed to reload collaborators", { pageId, error: err });
        setLoadError(t("Could not load collaborators. Please try again."));
        toast.error(t("Could not load collaborators. Please try again."));
      });
  }, [pageId, t]);

  useEffect(() => {
    // Skip while `pageId` is transiently undefined during a collab page-switch
    // (empty materialized page before the room hydrates); it re-runs with the
    // real id. `listCollaborators` also backstops a falsy id with an empty list.
    if (!pageId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void listCollaborators(pageId)
      .then((rows) => {
        if (!cancelled) setCollaborators(rows);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error("Failed to load collaborators", { pageId, error: err });
        setLoadError(t("Could not load collaborators. Please try again."));
        toast.error(t("Could not load collaborators. Please try again."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pageId, t]);

  const handleAdd = (): void => {
    const email = newEmail.trim();
    if (!email || adding) return;
    setAdding(true);
    void addCollaborator(pageId, email, newRole)
      .then((result) => {
        switch (result.status) {
          case "ok":
            toast.success(
              newRole === "editor"
                ? t("{{email}} can now edit this page.", { email })
                : t("{{email}} can now view this page.", { email }),
            );
            setNewEmail("");
            reload();
            break;
          case "user_not_found":
            toast.error(t("No registered user with that email."));
            break;
          case "is_owner":
            toast.info(t("That user already owns this page."));
            break;
          default:
            toast.error(t("Couldn't add collaborator. Please try again."));
        }
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t("Couldn't add collaborator."));
      })
      .finally(() => {
        setAdding(false);
      });
  };

  const handleChangeRole = (collaboratorId: string, role: CollaboratorRole): void => {
    const previous = collaborators;
    // Optimistic update; revert + toast on failure.
    setCollaborators((rows) =>
      rows.map((c) => (c.id === collaboratorId ? { ...c, role } : c)),
    );
    void updateCollaboratorRole(collaboratorId, role)
      .then((ok) => {
        if (!ok) {
          setCollaborators(previous);
          toast.error(t("Couldn't change role. Please try again."));
        }
      })
      .catch(() => {
        setCollaborators(previous);
        toast.error(t("Couldn't change role. Please try again."));
      });
  };

  const handleRemove = (collaboratorId: string): void => {
    const previous = collaborators;
    setCollaborators((rows) => rows.filter((c) => c.id !== collaboratorId));
    void removeCollaborator(collaboratorId)
      .then((ok) => {
        if (ok) {
          toast.success(t("Collaborator removed."));
        } else {
          setCollaborators(previous);
          toast.error(t("Couldn't remove collaborator. Please try again."));
        }
      })
      .catch(() => {
        setCollaborators(previous);
        toast.error(t("Couldn't remove collaborator. Please try again."));
      });
  };

  return {
    collaborators,
    loading,
    loadError,
    reload,
    newEmail,
    setNewEmail,
    newRole,
    setNewRole,
    adding,
    handleAdd,
    handleChangeRole,
    handleRemove,
  };
}
