/**
 * @file ScanAttach.tsx
 * @description The "who is wearing it?" part of a new-wristband scan on
 * `/manage`: search the attendee list (unattached people first; names, emails,
 * desk codes and ticket ids) and attach through `assign_wristband()`, or create a
 * new attendee straight from the scan. Export-safe.
 */
import { useMemo, useState, type SyntheticEvent } from "react";
import { Search, UserPlus } from "lucide-react";
import type { Attendee, OrganizerApi } from "@/lib/public/organizer-api";
import { ErrorNotice } from "./ErrorNotice";
import { attendeeSubtitle, formatRef, ghostButton, inputClass, matches, primaryButton, useManageText, type TicketsByAttendee } from "./manage-ui";

const NO_TICKETS: readonly never[] = [];

export function ScanAttach({
  wristbandId,
  attendees,
  tickets,
  api,
  onSaved,
}: {
  wristbandId: string;
  attendees: Attendee[];
  tickets: TicketsByAttendee;
  api: OrganizerApi;
  onSaved: (row: Attendee) => void;
}) {
  const text = useManageText();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTicket, setNewTicket] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const candidates = useMemo(() => {
    const q = query.trim();
    const pool = q ? attendees.filter((a) => matches(a, q, tickets.get(a.id) ?? NO_TICKETS)) : attendees.filter((a) => !a.wristband_id);
    return pool.slice(0, 8);
  }, [attendees, query, tickets]);

  const attach = async (attendee: Attendee) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.assignWristband(attendee.id, wristbandId));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const addAndAttach = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.createAttendee({ name: newName, ticket_id: newTicket, wristband_id: wristbandId });
      onSaved(created);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mt-3">
        {!adding ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-60" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
                placeholder={text("findAttendeePlaceholder")}
                aria-label={text("findAttendee")}
                className={`${inputClass} pl-9`}
              />
            </div>
            <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
              {candidates.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void attach(a);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left disabled:opacity-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{a.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[a.ref && formatRef(a.ref), attendeeSubtitle(a, tickets.get(a.id) ?? NO_TICKETS, text)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {a.wristband_id ? (
                      <span className="shrink-0 text-xs text-amber-700">{text("hasWristband", { id: a.wristband_id })}</span>
                    ) : (
                      <span className="shrink-0 text-xs font-semibold text-primary">{text("attach")}</span>
                    )}
                  </button>
                </li>
              ))}
              {candidates.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">{text("noMatchingAttendee")}</li>}
            </ul>
            <button
              type="button"
              onClick={() => {
                setAdding(true);
              }}
              className={`${ghostButton} mt-3`}
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" /> {text("newAttendee")}
            </button>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              void addAndAttach(event);
            }}
            className="flex flex-col gap-2"
          >
            <input
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
              }}
              placeholder={text("name")}
              aria-label={text("name")}
              required
              className={inputClass}
            />
            <input
              value={newTicket}
              onChange={(e) => {
                setNewTicket(e.target.value);
              }}
              placeholder={text("ticketIdOptional")}
              aria-label={text("ticketId")}
              className={inputClass}
            />
            <div className="flex gap-2">
              <button type="submit" disabled={busy || !newName.trim()} className={primaryButton}>
                {text("addAndAttach")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                }}
                className={ghostButton}
              >
                {text("back")}
              </button>
            </div>
          </form>
        )}
      </div>
      {error !== null && <ErrorNotice error={error} />}
    </>
  );
}
