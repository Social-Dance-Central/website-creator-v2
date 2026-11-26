/**
 * @file TeamPanel.tsx
 * @description The Team tab of `/manage`, for admins (festival schema 16; three roles since
 * schema 21, door + score since schema 29): who can sign in here and as what. Admins do
 * everything; door runs the entrance (scan, look people up, attach wristbands); score only
 * scans points in the rooms; door + score does both, without admin rights. Add an
 * email with a role, change a role, remove someone. The
 * project refuses to leave the festival without an admin (`last_admin`). Export-safe.
 */
import { useCallback, useEffect, useState, type SyntheticEvent } from "react";
import { Trash2, UserPlus } from "lucide-react";
import type { OrganizerApi, OrganizerRole, TeamMember } from "@/lib/public/organizer-api";
import { ErrorNotice } from "./ErrorNotice";
import { inputClass, primaryButton, selectChevron, useManageText } from "./manage-ui";

export function TeamPanel({ api, me }: { api: OrganizerApi; me: string }) {
  const text = useManageText();
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizerRole>("door");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => {
    try {
      setTeam(await api.listTeam());
    } catch (err) {
      setError(err);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      await reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const add = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api.setTeamMember(email, role);
      setEmail("");
    });
  };

  const roleSelect = (value: OrganizerRole, onChange: (r: OrganizerRole) => void, label: string) => (
    <select
      value={value}
      onChange={(e) => { onChange(e.target.value as OrganizerRole); }}
      aria-label={label}
      className={`w-44 shrink-0 rounded-xl border border-border bg-card py-2.5 pl-3 pr-9 text-base text-card-foreground outline-none focus:ring-2 focus:ring-primary bg-[right_0.6rem_center] bg-[length:0.7rem] ${selectChevron}`}
      disabled={busy}
    >
      <option value="admin">{text("roleAdmin")}</option>
      <option value="door">{text("roleDoor")}</option>
      <option value="score">{text("roleScore")}</option>
      <option value="door_score">{text("roleDoorScore")}</option>
    </select>
  );

  return (
    <div className="flex flex-col gap-4" data-testid="team-panel">
      <div className="rounded-2xl border border-border bg-card p-4 text-sm text-card-foreground">
        <p><span className="font-semibold">{text("roleAdmin")}</span> · {text("roleAdminHint")}</p>
        <p className="mt-1"><span className="font-semibold">{text("roleDoor")}</span> · {text("roleDoorHint")}</p>
        <p className="mt-1"><span className="font-semibold">{text("roleScore")}</span> · {text("roleScoreHint")}</p>
        <p className="mt-1"><span className="font-semibold">{text("roleDoorScore")}</span> · {text("roleDoorScoreHint")}</p>
      </div>
      <form onSubmit={add} className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <input
          type="email"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(e) => { setEmail(e.target.value); }}
          placeholder={text("email")}
          aria-label={text("email")}
          className={inputClass}
        />
        <div className="flex gap-2">
          {roleSelect(role, setRole, text("teamRoleOf", { email: email || "…" }))}
          <button type="submit" className={`${primaryButton} min-w-0 flex-1 whitespace-nowrap`} disabled={busy || !email.trim()}>
            <UserPlus className="h-4 w-4" aria-hidden="true" /> {text("teamAdd")}
          </button>
        </div>
      </form>
      {error !== null && <ErrorNotice error={error} className="text-sm text-red-700" />}
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground" aria-label={text("tabTeam")}>
        {(team ?? []).map((m) => (
          <li key={m.email} className="flex flex-col gap-2 px-4 py-3">
            <span className="truncate font-medium">
              {m.email}
              {m.email === me.toLowerCase() && <span className="font-normal text-muted-foreground"> ({text("teamYou")})</span>}
            </span>
            <span className="flex items-center gap-2">
              {roleSelect(m.role, (r) => { void run(() => api.setTeamMember(m.email, r)); }, text("teamRoleOf", { email: m.email }))}
              <button type="button" className="ml-auto rounded-full p-2" disabled={busy} onClick={() => { void run(() => api.removeTeamMember(m.email)); }} aria-label={text("teamRemove", { email: m.email })}>
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </button>
            </span>
          </li>
        ))}
        {team === null && <li className="px-3 py-2.5 text-sm text-muted-foreground">{text("loading")}</li>}
      </ul>
    </div>
  );
}
