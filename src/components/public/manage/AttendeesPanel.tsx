/**
 * @file AttendeesPanel.tsx
 * @description The Attendees tab of `/manage`: search the loaded list (names,
 * emails, desk codes, wristbands and ticket ids), open a person (their tickets,
 * account and wristband: attach or replace it there), edit them, add a new one.
 * Each row carries its house colour as a stripe on the left; admins can export
 * the list (what the search and filter show, uncapped) as CSV.
 * Export-safe.
 */
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Download, RefreshCw, Search, UserPlus } from "lucide-react";
import { findTeam } from "@/components/public/account/account-ui";
import type { Attendee, OrganizerApi, Ticket } from "@/lib/public/organizer-api";
import { AttendeeDetail } from "./AttendeeDetail";
import { AttendeeForm } from "./AttendeeForm";
import { ManageTeamsContext } from "./PersonPass";
import { attendeesCsv, attendeeSubtitle, formatRef, ghostButton, inputClass, matches, passChoices, primaryButton, useManageText, type BandKinds, type PointsData, type TicketsByAttendee } from "./manage-ui";

const NO_TICKETS: readonly never[] = [];

export function AttendeesPanel({
  api,
  attendees,
  tickets,
  bandKinds,
  sharedEmails,
  points,
  isAdmin = true,
  loading,
  onReload,
  onSaved,
  onTicketSaved,
  onRemoved,
}: {
  api: OrganizerApi;
  attendees: Attendee[] | null;
  tickets: TicketsByAttendee;
  bandKinds: BandKinds;
  /** Ticket emails on more than one ticket: the door may give such a ticket to a friend's email. */
  sharedEmails?: ReadonlySet<string>;
  /** Undefined for staff (no points). */
  points?: PointsData;
  /** Staff (schema 16) look people up and attach wristbands only: no adding or editing. */
  isAdmin?: boolean;
  loading: boolean;
  onReload: () => void;
  onSaved: (row: Attendee) => void;
  /** The pass ticket of someone just added by hand. */
  onTicketSaved?: (row: Ticket) => void;
  onRemoved: (id: string) => void;
}) {
  const text = useManageText();
  const [query, setQuery] = useState("");
  // The open person, by id: the view follows the list as it changes (a save, a reload).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  // Opening a person unmounts the list, so remember the page scroll on the way in and
  // put it back when we land on the list again (tapping back), instead of jumping to the top.
  const savedScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!selectedId && !adding && savedScroll.current !== null) {
      window.scrollTo(0, savedScroll.current);
      savedScroll.current = null;
    }
  }, [selectedId, adding]);
  // Teams are set by name (schema 15): the ones already in the list are the choices; the
  // "no team yet" filter finds the people the desk still has to place.
  const [withoutTeamOnly, setWithoutTeamOnly] = useState(false);
  const teams = useMemo(
    () => [...new Set((attendees ?? []).map((a) => a.team?.trim()).filter((t): t is string => Boolean(t)))].sort((a, b) => a.localeCompare(b)),
    [attendees],
  );
  const withoutTeam = useMemo(() => (attendees ?? []).filter((a) => a.team === null).length, [attendees]);
  const houses = useContext(ManageTeamsContext);
  const filtered = useMemo(
    () => (attendees ?? []).filter((a) => (!withoutTeamOnly || a.team === null) && matches(a, query, tickets.get(a.id) ?? NO_TICKETS)),
    [attendees, query, tickets, withoutTeamOnly],
  );
  const rows = useMemo(() => filtered.slice(0, 200), [filtered]);
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([attendeesCsv(filtered, tickets)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendees-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 0);
  };
  const passes = useMemo(() => passChoices([...tickets.values()].flat()), [tickets]);
  const withBand = useMemo(() => (attendees ?? []).filter((a) => a.wristband_id).length, [attendees]);
  const selected = selectedId ? (attendees ?? []).find((a) => a.id === selectedId) ?? null : null;

  if (selected && editing) {
    return (
      <AttendeeForm
        api={api}
        attendee={selected}
        tickets={tickets.get(selected.id) ?? NO_TICKETS}
        teams={teams}
        onDone={(row) => {
          if (row) onSaved(row);
          setEditing(false);
        }}
        onRemoved={(id) => {
          onRemoved(id);
          setEditing(false);
          setSelectedId(null);
        }}
      />
    );
  }
  if (selected) {
    return (
      <AttendeeDetail
        api={api}
        attendee={selected}
        tickets={tickets.get(selected.id) ?? NO_TICKETS}
        bandKinds={bandKinds}
        points={points}
        onSaved={onSaved}
        onEdit={isAdmin ? () => { setEditing(true); } : undefined}
        canUnlink={isAdmin}
        sharedEmails={sharedEmails}
        onBack={() => {
          setSelectedId(null);
        }}
      />
    );
  }
  if (adding) {
    return (
      <AttendeeForm
        api={api}
        teams={teams}
        passes={passes}
        onTicketSaved={onTicketSaved}
        onDone={(row) => {
          if (row) onSaved(row);
          setAdding(false);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-60" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder={text("searchAttendeesPlaceholder")}
            aria-label={text("searchAttendees")}
            className={`${inputClass} pl-9`}
          />
        </div>
        <button type="button" onClick={onReload} className={ghostButton} aria-label={text("reloadAttendees")} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
        </button>
        {isAdmin && (
          <button type="button" onClick={exportCsv} className={ghostButton} aria-label={text("exportAttendees")} title={text("exportAttendees")} disabled={!filtered.length}>
            <Download className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
            }}
            className={primaryButton}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" /> {text("add")}
          </button>
        )}
      </div>
      {attendees && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{text("attendeeCount", { count: attendees.length, withBand })}</p>
          {(withoutTeam > 0 && teams.length > 0) || withoutTeamOnly ? (
            <button
              type="button"
              aria-pressed={withoutTeamOnly}
              onClick={() => {
                setWithoutTeamOnly(!withoutTeamOnly);
              }}
              className={`rounded-full border px-3 py-1 text-sm ${withoutTeamOnly ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
            >
              {withoutTeamOnly ? text("showEveryone") : text("withoutTeam", { count: withoutTeam })}
            </button>
          ) : null}
        </div>
      )}
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-card-foreground">
        {rows.map((a) => {
          const house = findTeam(houses, a.team)?.color;
          return (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => {
                  savedScroll.current = window.scrollY;
                  setSelectedId(a.id);
                }}
                // The house colour as a stripe down the left edge (inset, so rows without a house line up).
                style={house ? { boxShadow: `inset 6px 0 0 ${house}` } : undefined}
                data-house={house ? a.team?.trim() : undefined}
                className="flex w-full items-center justify-between gap-3 py-3 pl-5 pr-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{a.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[a.ref && formatRef(a.ref), attendeeSubtitle(a, tickets.get(a.id) ?? NO_TICKETS, text)].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {a.wristband_id ? (
                  <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 font-mono text-xs text-green-800">{a.wristband_id}</span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">{text("noWristband")}</span>
                )}
              </button>
            </li>
          );
        })}
        {rows.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{attendees ? text("noAttendeesMatch") : loading ? text("loading") : ""}</li>}
      </ul>
    </div>
  );
}
