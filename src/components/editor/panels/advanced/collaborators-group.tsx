/**
 * @file collaborators-group.tsx
 * @description Builds AdvancedPanel's "Collaborators" PanelGroup — the owner-only
 * page-sharing UI: a list of current collaborators (role + remove, with a
 * viewer/editor role switch), plus an add-by-email form. Returned as a plain
 * `<PanelGroup>` element for the same reason as `import-group.tsx` (see its header
 * comment): <PanelList> shallowly inspects each direct child's props.
 */
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { RoleBadge, type Role } from "@/components/editor/shared/RoleBadge";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { Loader2, Trash2, Users } from "lucide-react";
import { i18nextEditor } from "@/i18n/i18n";
import type { useCollaborators, CollaboratorRole } from "./use-collaborators";
import type { Collaborator } from "@/lib/supabase/queries";

// ROLE_OPTIONS.label values are the CANONICAL English source strings, rendered
// dynamically via i18nextEditor.t(opt.label) below — register these exact
// literals centrally: "Viewer", "Editor".
const ROLE_OPTIONS: { value: CollaboratorRole; label: string }[] = [
  { value: "viewer", label: "Viewer" },
  { value: "editor", label: "Editor" },
];

/** A row's label — the invited email, falling back to a short id when older rows
 *  predate the invited_email column. */
function collaboratorLabel(c: Collaborator): string {
  return (
    c.invited_email ??
    i18nextEditor.t("User {{id}}", { id: c.user_id.slice(0, 8) })
  );
}

function isEditableRole(role: string): role is CollaboratorRole {
  return role === "viewer" || role === "editor";
}

export function buildCollaboratorsGroup({
  collaborators,
  loading,
  newEmail,
  setNewEmail,
  newRole,
  setNewRole,
  adding,
  handleAdd,
  handleChangeRole,
  handleRemove,
}: ReturnType<typeof useCollaborators>) {
  return (
    <PanelGroup id="collaborators-group"
      key="collaborators"
      title={i18nextEditor.t("Collaborators")}
      summary={i18nextEditor.t("Share with viewers & editors")}
      icon={Users}
    >
      <p className="text-xs text-chrome-ink-3">
        {i18nextEditor.t(
          "Give another registered account access to this page. Editors can change and save it; viewers have read-only access. The email must belong to an existing account.",
        )}
      </p>

      {/* Current collaborators */}
      <div className="flex flex-col gap-2">
        {loading ? (
          <span className="flex items-center gap-1.5 text-sm text-chrome-ink-3">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {i18nextEditor.t("Loading…")}
          </span>
        ) : collaborators.length === 0 ? (
          <p className="text-sm text-chrome-ink-3">{i18nextEditor.t("No collaborators yet.")}</p>
        ) : (
          collaborators.map((c) => (
            <div key={c.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-chrome-ink" title={collaboratorLabel(c)}>
                {collaboratorLabel(c)}
              </span>
              {isEditableRole(c.role) ? (
                <ChromeSegmented<CollaboratorRole>
                  options={ROLE_OPTIONS.map((opt) => ({ ...opt, label: i18nextEditor.t(opt.label) }))}
                  value={c.role}
                  onChange={(role) => { handleChangeRole(c.id, role); }}
                  ariaLabel={i18nextEditor.t("Role for {{name}}", { name: collaboratorLabel(c) })}
                />
              ) : (
                <RoleBadge role={c.role as Role} size="sm" />
              )}
              <Button
                variant="ghost"
                size="icon"
                className="size-7 shrink-0 text-chrome-ink-3 hover:text-chrome-danger"
                onClick={() => { handleRemove(c.id); }}
                aria-label={i18nextEditor.t("Remove {{name}}", { name: collaboratorLabel(c) })}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))
        )}
      </div>

      {/* Add by email */}
      <div className="flex flex-col gap-2 border-t border-chrome-line pt-3">
        <FieldRow
          label={i18nextEditor.t("Add collaborator (email)")}
          htmlFor="collab-email"
          help={i18nextEditor.t("The email must belong to a registered user.")}
          action={
            <ChromeSegmented<CollaboratorRole>
              options={ROLE_OPTIONS.map((opt) => ({ ...opt, label: i18nextEditor.t(opt.label) }))}
              value={newRole}
              onChange={setNewRole}
              ariaLabel={i18nextEditor.t("Role for new collaborator")}
            />
          }
        >
          <Input
            id="collab-email"
            type="email"
            value={newEmail}
            onChange={(e) => { setNewEmail(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); handleAdd(); }
            }}
            placeholder={i18nextEditor.t("teammate@example.com")}
            autoComplete="off"
          />
        </FieldRow>
        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          disabled={newEmail.trim() === "" || adding}
          onClick={handleAdd}
        >
          {adding && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          {i18nextEditor.t("Add collaborator")}
        </Button>
      </div>
    </PanelGroup>
  );
}
