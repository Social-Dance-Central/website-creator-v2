/**
 * @file CollaboratorsDialog.tsx
 * @description Owner-only dialog to list, add (by email), and remove page
 * collaborators. ADD goes through the `add_collaborator` RPC (resolves email ->
 * user with elevated privileges); LIST and REMOVE are plain RLS-gated queries.
 */

import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Mail, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import {
  addCollaborator,
  listCollaborators,
  removeCollaborator,
} from "@/lib/supabase/queries";
import type { Collaborator } from "@/lib/supabase/queries";

interface CollaboratorsDialogProps {
  pageId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Role = "editor" | "viewer";

/** Simple, permissive email shape check (server does the authoritative check). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Map a stored role to a human label via a literal switch (no dynamic index). */
function roleLabel(role: string): string {
  switch (role) {
    case "editor":
      return "Editor";
    case "viewer":
      return "Viewer";
    case "owner":
      return "Owner";
    default:
      return role;
  }
}

/** A single collaborator row with its own remove-confirmation dialog. */
function CollaboratorRow({
  collaborator,
  onRemove,
}: {
  collaborator: Collaborator;
  onRemove: (id: string) => Promise<void>;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  const handleConfirm = useCallback(async () => {
    setRemoving(true);
    try {
      await onRemove(collaborator.id);
      setConfirmOpen(false);
    } finally {
      setRemoving(false);
    }
  }, [collaborator.id, onRemove]);

  const displayName = collaborator.invited_email ?? collaborator.user_id;
  const isActive = collaborator.accepted_at != null;

  return (
    <div className="flex items-center gap-2 rounded-lg border border-border p-2">
      <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{displayName}</p>
        <p className="text-xs text-muted-foreground">
          {isActive ? "Active" : "Pending"}
        </p>
      </div>
      <Badge variant="secondary" className="shrink-0">
        {roleLabel(collaborator.role)}
      </Badge>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Remove collaborator"
          title="Remove collaborator"
          className="shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => { setConfirmOpen(true); }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove collaborator?</AlertDialogTitle>
            <AlertDialogDescription>
              Remove this collaborator? They&apos;ll lose access to this page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirm();
              }}
            >
              {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function CollaboratorsDialog({ pageId, open, onOpenChange }: CollaboratorsDialogProps) {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listCollaborators(pageId);
      setCollaborators(rows);
    } finally {
      setLoading(false);
    }
  }, [pageId]);

  useEffect(() => {
    if (!open) return;
    void refresh();
  }, [open, refresh]);

  const handleRemove = useCallback(
    async (id: string) => {
      const ok = await removeCollaborator(id);
      if (ok) {
        toast.success("Collaborator removed");
        await refresh();
      } else {
        toast.error("Couldn't remove collaborator. Please try again.");
      }
    },
    [refresh],
  );

  const handleAdd = useCallback(async () => {
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      toast.error("Enter a valid email");
      return;
    }

    setSubmitting(true);
    try {
      const result = await addCollaborator(pageId, trimmed, role);
      switch (result.status) {
        case "ok":
          toast.success(`Added ${trimmed} as ${roleLabel(role)}`);
          setEmail("");
          await refresh();
          break;
        case "user_not_found":
          toast.error(
            "No account found for that email. Ask them to sign in once first, then add them.",
          );
          break;
        case "is_owner":
          toast.error("That email is the page owner.");
          break;
        default:
          toast.error("Couldn't add collaborator");
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't add collaborator";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }, [email, pageId, role, refresh]);

  const addDisabled = submitting || email.trim() === "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Collaborators
          </DialogTitle>
          <DialogDescription>
            People you add can edit this site. They must already have an account
            (have signed in at least once).
          </DialogDescription>
        </DialogHeader>

        {/* List */}
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : collaborators.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No collaborators yet.
          </p>
        ) : (
          <div className="space-y-2">
            {collaborators.map((c) => (
              <CollaboratorRow key={c.id} collaborator={c} onRemove={handleRemove} />
            ))}
          </div>
        )}

        {/* Add form */}
        <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row">
          <Input
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !addDisabled) {
                e.preventDefault();
                void handleAdd();
              }
            }}
            placeholder="collaborator@example.com"
            disabled={submitting}
            aria-label="Collaborator email"
            className="flex-1"
          />
          <Select
            value={role}
            onValueChange={(v) => { setRole(v as Role); }}
          >
            <SelectTrigger aria-label="Collaborator role" disabled={submitting}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="editor">Editor</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            disabled={addDisabled}
            onClick={() => { void handleAdd(); }}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            <span className="ml-1">Add</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
