/**
 * @file AttendeesPanel.tsx
 * @description The Attendees tab of `/manage`: search the loaded list (names,
 * emails, desk codes, wristbands and ticket ids), open a person (their tickets,
 * account and wristband: attach or replace it there), edit them, add a new one.
 * Export-safe.
 */
import { useMemo, useState } from "react";
import { RefreshCw, Search, UserPlus } from "lucide-react";
import type { Attendee, OrganizerApi } from "@/lib/public/organizer-api";
import { AttendeeDetail } from "./AttendeeDetail";
import { AttendeeForm } from "./AttendeeForm";
import { attendeeSubtitle, formatRef, ghostButton, inputClass, matches, primaryButton, useManageText, type TicketsByAttendee } from "./manage-ui";

const NO_TICKETS: readonly never[] = [];

export function AttendeesPanel({
  api,
  attendees,
  tickets,
  loading,
  onReload,
  onSaved,
  onRemoved,
}: {
  api: OrganizerApi;
  attendees: Attendee[] | null;
  tickets: TicketsByAttendee;
  loading: boolean;
  onReload: () => void;
  onSaved: (row: Attendee) => void;
  onRemoved: (id: string) => void;
}) {
  const text = useManageText();
  const [query, setQuery] = useState("");
  // The open person, by id: the view follows the list as it changes (a save, a reload).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(
    () => (attendees ?? []).filter((a) => matches(a, query, tickets.get(a.id) ?? NO_TICKETS)).slice(0, 200),
    [attendees, query, tickets],
  );
  const withBand = useMemo(() => (attendees ?? []).filter((a) => a.wristband_id).length, [attendees]);
  const selected = selectedId ? (attendees ?? []).find((a) => a.id === selectedId) ?? null : null;

  if (selected && editing) {
    return (
      <AttendeeForm
        api={api}
        attendee={selected}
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
        onSaved={onSaved}
        onEdit={() => {
          setEditing(true);
        }}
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
        <button
          type="button"
          onClick={() => {
            setAdding(true);
          }}
          className={primaryButton}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" /> {text("add")}
        </button>
      </div>
      {attendees && <p className="text-xs text-muted-foreground">{text("attendeeCount", { count: attendees.length, withBand })}</p>}
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground">
        {rows.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => {
                setSelectedId(a.id);
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left"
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
        ))}
        {rows.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{attendees ? text("noAttendeesMatch") : loading ? text("loading") : ""}</li>}
      </ul>
    </div>
  );
}
