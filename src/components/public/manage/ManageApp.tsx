/**
 * @file ManageApp.tsx
 * @description The published app's management screen (`/manage`), for the
 * festival's organizers: sign in with an emailed code, then scan wristbands at
 * the entrance and keep the attendee list — the people behind tickets and
 * wristbands (supabase-app schema 2). Built for the door: the attendee list is
 * loaded once and searched on the phone, a scan resolves locally in an instant,
 * and only an attach/add is a network write. A scanned wristband that is already
 * attached shows who wears it; a new one asks which attendee (by name, ticket or
 * email, or a new one) to attach it to. Talks only to the festival's own
 * project through `createOrganizerApi`; nothing here reaches the editor.
 * Renders a neutral shell until mounted so the prerendered HTML hydrates cleanly.
 * Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { Check, LogOut, QrCode, RefreshCw, ScanLine, Search, UserPlus, Users, X } from "lucide-react";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import {
  OrganizerApiError,
  appBackendFromPage,
  createOrganizerApi,
  type Attendee,
  type OrganizerApi,
  type OrganizerSession,
} from "@/lib/public/organizer-api";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import { QrScannerView } from "./QrScannerView";
import type { Page } from "@/types";

export interface ManageAppProps {
  /** The published page (a partial one in the dev harness). */
  page: Partial<Page>;
  /** Test seam: a client built for this page is the default. */
  api?: OrganizerApi;
}

type Tab = "scan" | "attendees";

const inputClass =
  "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-base text-card-foreground outline-none focus:ring-2 focus:ring-primary";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const ghostButton = "inline-flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold";

function describe(error: unknown): string {
  if (error instanceof OrganizerApiError) return error.message;
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function matches(attendee: Attendee, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [attendee.name, attendee.ticket_id, attendee.email, attendee.wristband_id].some((v) => v && v.toLowerCase().includes(q));
}

export function ManageApp({ page, api: apiProp }: ManageAppProps) {
  const colors = useEffectiveColors(page);
  const backend = useMemo(() => appBackendFromPage(page), [page]);
  const api = useMemo(() => apiProp ?? (backend ? createOrganizerApi(backend) : null), [apiProp, backend]);
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<OrganizerSession | null>(null);

  useEffect(() => {
    setMounted(true);
    if (!api) return;
    setSession(api.session);
    return api.onSession(setSession);
  }, [api]);

  const appName = page.app_name || page.title || "App";
  const themeStyle = useMemo(
    () => ({ ...buildThemeVars(colors, { borderRadius: "12px", shadow: "none", fontHeading: "inherit" }), minHeight: "100vh" }),
    [colors],
  );

  return (
    <div data-theme-root className="bg-background text-foreground" style={themeStyle}>
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 pb-8 pt-[max(16px,env(safe-area-inset-top))]">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Manage</p>
            <h1 className="truncate text-xl font-bold">{appName}</h1>
          </div>
          {session && api && (
            <button type="button" onClick={() => {
              void api.signOut();
            }} className={ghostButton} aria-label={`Sign out ${session.email}`}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </button>
          )}
        </header>
        {!mounted ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : !api ? (
          <NoBackend />
        ) : !session ? (
          <SignIn api={api} />
        ) : (
          <Workspace api={api} session={session} />
        )}
      </div>
    </div>
  );
}

function NoBackend() {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <p className="font-semibold">This app has no backend yet.</p>
      <p className="mt-1 text-sm text-muted-foreground">
        An admin sets it up in the editor under Admin → App backend, then publishes the app again.
      </p>
    </div>
  );
}

function SignIn({ api }: { api: OrganizerApi }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestCode = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.requestCode(email);
      setStep("code");
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.verifyCode(email, code);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        void (step === "email" ? requestCode(event) : verify(event));
      }} className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <h2 className="text-lg font-semibold">Organizer sign-in</h2>
      {step === "email" ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">We will email you a one-time code.</p>
          <label className="mt-4 block text-sm font-medium" htmlFor="manage-email">
            Email
          </label>
          <input
            id="manage-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            className={`${inputClass} mt-1`}
          />
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">Enter the code we sent to {email.trim().toLowerCase()}.</p>
          <p className="mt-1 text-xs text-muted-foreground" data-testid="link-instead-of-code">
            Got a link instead of a code? Ask a Social Dance Central admin to update the festival's Magic Link and Confirm signup email templates. The link won't sign you in here.
          </p>
          <label className="mt-4 block text-sm font-medium" htmlFor="manage-code">
            Code
          </label>
          <input
            id="manage-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
            }}
            className={`${inputClass} mt-1 tracking-[0.3em]`}
          />
        </>
      )}
      {error && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={busy} className={primaryButton}>
          {step === "email" ? "Send code" : "Sign in"}
        </button>
        {step === "code" && (
          <button type="button" onClick={() => {
              setStep("email");
            }} className={ghostButton}>
            Change email
          </button>
        )}
      </div>
    </form>
  );
}

/** Signed-in: the attendee list (loaded once) shared by the Scan and Attendees tabs. */
function Workspace({ api, session }: { api: OrganizerApi; session: OrganizerSession }) {
  const [tab, setTab] = useState<Tab>("scan");
  const [attendees, setAttendees] = useState<Attendee[] | null>(null);
  // Codes generated in the editor's Notifications tab (schema 4). Empty when none
  // were generated, or on a project without the registry: then nothing is flagged.
  const [registered, setRegistered] = useState<ReadonlySet<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [list, codes] = await Promise.all([api.listAttendees(), api.listCodes().catch(() => [])]);
      setAttendees(list);
      setRegistered(new Set(codes.map((c) => c.id)));
    } catch (err) {
      setLoadError(describe(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const upsert = useCallback((row: Attendee) => {
    setAttendees((list) => {
      const next = (list ?? []).filter((a) => a.id !== row.id);
      next.push(row);
      next.sort((a, b) => a.name.localeCompare(b.name));
      return next;
    });
  }, []);
  const remove = useCallback((id: string) => {
    setAttendees((list) => (list ?? []).filter((a) => a.id !== id));
  }, []);

  return (
    <>
      <nav className="mb-4 grid grid-cols-2 gap-2 rounded-full border border-border p-1" aria-label="Manage sections">
        {(
          [
            ["scan", "Scan", ScanLine],
            ["attendees", "Attendees", Users],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
            }}
            aria-current={tab === id ? "page" : undefined}
            className={`inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ${tab === id ? "bg-primary text-primary-foreground" : ""}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            {id === "attendees" && attendees && <span className="text-xs opacity-80">({attendees.length})</span>}
          </button>
        ))}
      </nav>
      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{loadError}</span>
          <button type="button" onClick={() => {
              void reload();
            }} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}
      {attendees && attendees.length === 0 && !loading && !loadError && (
        <p className="mb-4 rounded-xl border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
          No attendees yet. If you expected some, check that {session.email} is listed as an organizer.
        </p>
      )}
      {tab === "scan" ? (
        <ScanPanel api={api} attendees={attendees ?? []} registered={registered} onSaved={upsert} />
      ) : (
        <AttendeesPanel
          api={api}
          attendees={attendees}
          loading={loading}
          onReload={() => {
            void reload();
          }}
          onSaved={upsert}
          onRemoved={remove}
        />
      )}
    </>
  );
}

type ScanState =
  | { kind: "idle" }
  | { kind: "unknown"; text: string }
  | { kind: "attached"; id: string; attendee: Attendee }
  | { kind: "new"; id: string }
  | { kind: "done"; id: string; attendee: Attendee };

function ScanPanel({
  api,
  attendees,
  registered,
  onSaved,
}: {
  api: OrganizerApi;
  attendees: Attendee[];
  registered: ReadonlySet<string>;
  onSaved: (row: Attendee) => void;
}) {
  const [camera, setCamera] = useState(false);
  const [scan, setScan] = useState<ScanState>({ kind: "idle" });
  const [manual, setManual] = useState("");
  const attendeesRef = useRef(attendees);
  attendeesRef.current = attendees;

  const resolve = useCallback((text: string) => {
    const parsed = parseWristbandScan(text);
    if (!parsed) {
      setScan({ kind: "unknown", text });
      return;
    }
    const wearer = attendeesRef.current.find((a) => a.wristband_id === parsed.id);
    setScan(wearer ? { kind: "attached", id: parsed.id, attendee: wearer } : { kind: "new", id: parsed.id });
  }, []);

  const submitManual = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (manual.trim()) resolve(manual);
  };

  const sheetOpen = scan.kind !== "idle";

  return (
    <div className="flex flex-col gap-4">
      {sheetOpen && (
        <ScanResult
          scan={scan}
          unregistered={scan.kind === "new" && registered.size > 0 && !registered.has(scan.id)}
          attendees={attendees}
          api={api}
          onSaved={(row, id) => {
            onSaved(row);
            setScan({ kind: "done", id, attendee: row });
          }}
          onClose={() => {
            setScan({ kind: "idle" });
            setManual("");
          }}
        />
      )}
      {camera ? (
        <QrScannerView onScan={resolve} paused={sheetOpen} className="aspect-[4/5] w-full" />
      ) : (
        <button
          type="button"
          onClick={() => {
              setCamera(true);
            }}
          className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card text-card-foreground"
        >
          <QrCode className="h-12 w-12" aria-hidden="true" />
          <span className="text-base font-semibold">Start camera</span>
          <span className="px-6 text-center text-sm text-muted-foreground">Point it at the QR code on the wristband.</span>
        </button>
      )}
      <form onSubmit={submitManual} className="flex gap-2">
        <input
          value={manual}
          onChange={(e) => {
              setManual(e.target.value);
            }}
          placeholder="Or type the wristband code"
          aria-label="Wristband code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className={inputClass}
        />
        <button type="submit" className={primaryButton} disabled={!manual.trim()}>
          Look up
        </button>
      </form>
    </div>
  );
}

function ScanResult({
  scan,
  unregistered,
  attendees,
  api,
  onSaved,
  onClose,
}: {
  scan: Exclude<ScanState, { kind: "idle" }>;
  /** A valid code that isn't in any generated batch (possibly copied or from another event). */
  unregistered: boolean;
  attendees: Attendee[];
  api: OrganizerApi;
  onSaved: (row: Attendee, id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTicket, setNewTicket] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidates = useMemo(() => {
    if (scan.kind !== "new") return [];
    const q = query.trim();
    const pool = q ? attendees.filter((a) => matches(a, q)) : attendees.filter((a) => !a.wristband_id);
    return pool.slice(0, 8);
  }, [attendees, query, scan.kind]);

  const attach = async (attendee: Attendee) => {
    if (scan.kind !== "new") return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.attachWristband(attendee.id, scan.id), scan.id);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const addAndAttach = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (scan.kind !== "new") return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.createAttendee({ name: newName, ticket_id: newTicket, wristband_id: scan.id });
      onSaved(created, scan.id);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const tone =
    scan.kind === "attached" || scan.kind === "done" ? "border-green-500 bg-green-50 text-green-900" : scan.kind === "unknown" ? "border-amber-400 bg-amber-50 text-amber-900" : "border-border bg-card text-card-foreground";

  return (
    <section className={`rounded-2xl border p-4 ${tone}`} aria-live="polite" data-testid="scan-result">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {scan.kind === "unknown" && (
            <>
              <p className="font-semibold">Not a wristband code</p>
              <p className="mt-1 break-all text-sm opacity-80">{scan.text}</p>
            </>
          )}
          {(scan.kind === "attached" || scan.kind === "done") && (
            <>
              <p className="flex items-center gap-2 text-lg font-bold">
                <Check className="h-5 w-5" aria-hidden="true" /> {scan.attendee.name}
              </p>
              <p className="mt-1 text-sm opacity-80">
                {scan.kind === "done" ? "Wristband attached" : "Wristband already attached"} · {scan.id}
                {scan.attendee.ticket_id ? ` · Ticket ${scan.attendee.ticket_id}` : ""}
              </p>
            </>
          )}
          {scan.kind === "new" && (
            <>
              <p className="font-semibold">New wristband {scan.id}</p>
              {unregistered && (
                <p className="mt-1 rounded-lg bg-amber-100 px-2 py-1 text-sm text-amber-900" role="alert">
                  This code isn't from any of your printed batches. Check the wristband before attaching it.
                </p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">Who is wearing it?</p>
            </>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-2" aria-label="Close">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {scan.kind === "new" && (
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
                  placeholder="Name, ticket or email"
                  aria-label="Find attendee"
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
                          {[a.ticket_id && `Ticket ${a.ticket_id}`, a.email].filter(Boolean).join(" · ") || "No ticket"}
                        </span>
                      </span>
                      {a.wristband_id ? (
                        <span className="shrink-0 text-xs text-amber-700">has {a.wristband_id}</span>
                      ) : (
                        <span className="shrink-0 text-xs font-semibold text-primary">Attach</span>
                      )}
                    </button>
                  </li>
                ))}
                {candidates.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">No matching attendee.</li>}
              </ul>
              <button type="button" onClick={() => {
              setAdding(true);
            }} className={`${ghostButton} mt-3`}>
                <UserPlus className="h-4 w-4" aria-hidden="true" /> New attendee
              </button>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                void addAndAttach(event);
              }}
              className="flex flex-col gap-2">
              <input value={newName} onChange={(e) => {
              setNewName(e.target.value);
            }} placeholder="Name" aria-label="Name" required className={inputClass} />
              <input value={newTicket} onChange={(e) => {
              setNewTicket(e.target.value);
            }} placeholder="Ticket id (optional)" aria-label="Ticket id" className={inputClass} />
              <div className="flex gap-2">
                <button type="submit" disabled={busy || !newName.trim()} className={primaryButton}>
                  Add and attach
                </button>
                <button type="button" onClick={() => {
              setAdding(false);
            }} className={ghostButton}>
                  Back
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      {error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function AttendeesPanel({
  api,
  attendees,
  loading,
  onReload,
  onSaved,
  onRemoved,
}: {
  api: OrganizerApi;
  attendees: Attendee[] | null;
  loading: boolean;
  onReload: () => void;
  onSaved: (row: Attendee) => void;
  onRemoved: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Attendee | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (attendees ?? []).filter((a) => matches(a, query)).slice(0, 200), [attendees, query]);
  const withBand = useMemo(() => (attendees ?? []).filter((a) => a.wristband_id).length, [attendees]);

  if (selected) {
    return (
      <AttendeeForm
        api={api}
        attendee={selected}
        onDone={(row) => {
          if (row) onSaved(row);
          setSelected(null);
        }}
        onRemoved={(id) => {
          onRemoved(id);
          setSelected(null);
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
          <input value={query} onChange={(e) => {
              setQuery(e.target.value);
            }} placeholder="Search name, ticket, email, wristband" aria-label="Search attendees" className={`${inputClass} pl-9`} />
        </div>
        <button type="button" onClick={onReload} className={ghostButton} aria-label="Reload attendees" disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => {
              setAdding(true);
            }} className={primaryButton}>
          <UserPlus className="h-4 w-4" aria-hidden="true" /> Add
        </button>
      </div>
      {attendees && (
        <p className="text-xs text-muted-foreground">
          {attendees.length} attendees · {withBand} with a wristband
        </p>
      )}
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground">
        {rows.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => {
              setSelected(a);
            }} className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left">
              <span className="min-w-0">
                <span className="block truncate font-medium">{a.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[a.ticket_id && `Ticket ${a.ticket_id}`, a.email].filter(Boolean).join(" · ") || "No ticket"}
                </span>
              </span>
              {a.wristband_id ? (
                <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 font-mono text-xs text-green-800">{a.wristband_id}</span>
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">no wristband</span>
              )}
            </button>
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{attendees ? "No attendees match." : loading ? "Loading…" : ""}</li>}
      </ul>
    </div>
  );
}

function AttendeeForm({
  api,
  attendee,
  onDone,
  onRemoved,
}: {
  api: OrganizerApi;
  attendee?: Attendee;
  onDone: (row: Attendee | null) => void;
  onRemoved?: (id: string) => void;
}) {
  const [name, setName] = useState(attendee?.name ?? "");
  const [email, setEmail] = useState(attendee?.email ?? "");
  const [ticket, setTicket] = useState(attendee?.ticket_id ?? "");
  const [wristband, setWristband] = useState(attendee?.wristband_id ?? "");
  const [instagram, setInstagram] = useState(attendee?.instagram ?? "");
  const [notes, setNotes] = useState(attendee?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const band = wristband.trim() ? parseWristbandScan(wristband)?.id : null;
    if (wristband.trim() && !band) {
      setError("That wristband code is not valid.");
      setBusy(false);
      return;
    }
    // Never profile_public: profiles are private unless the attendee makes theirs public.
    const input = { name, email, ticket_id: ticket, wristband_id: band ?? null, instagram, notes };
    try {
      onDone(attendee ? await api.updateAttendee(attendee.id, input) : await api.createAttendee(input));
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!attendee || !onRemoved) return;
    if (!window.confirm(`Delete ${attendee.name}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteAttendee(attendee.id);
      onRemoved(attendee.id);
    } catch (err) {
      setError(describe(err));
      setBusy(false);
    }
  };

  const field = (id: string, label: string, value: string, set: (v: string) => void, extra: Record<string, unknown> = {}) => (
    <label className="block text-sm font-medium" htmlFor={id}>
      {label}
      <input
        id={id}
        value={value}
        onChange={(e) => {
          set(e.target.value);
        }}
        className={`${inputClass} mt-1 font-normal`}
        {...extra}
      />
    </label>
  );

  return (
    <form
      onSubmit={(event) => {
        void save(event);
      }}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <h2 className="text-lg font-semibold">{attendee ? "Edit attendee" : "New attendee"}</h2>
      {field("att-name", "Name", name, setName, { required: true, autoComplete: "off" })}
      {field("att-ticket", "Ticket id", ticket, setTicket, { autoComplete: "off" })}
      {field("att-email", "Email", email, setEmail, { type: "email", inputMode: "email", autoComplete: "off" })}
      {field("att-wristband", "Wristband code", wristband, setWristband, { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false })}
      {field("att-instagram", "Instagram", instagram, setInstagram, { autoCapitalize: "none", autoCorrect: "off", placeholder: "handle without @" })}
      {field("att-notes", "Notes (organizers only)", notes, setNotes)}
      <p className="text-sm" data-testid="att-profile-status">
        {attendee?.profile_public
          ? "Profile: Public — the attendee made it public (the wristband link shows their name and links)."
          : "Profile: Private — the attendee can make it public once attendee sign-in is available."}
      </p>
      {error && (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy || !name.trim()} className={primaryButton}>
          {attendee ? "Save" : "Add"}
        </button>
        <button
          type="button"
          onClick={() => {
            onDone(null);
          }}
          className={ghostButton}
        >
          Cancel
        </button>
        {attendee && onRemoved && (
          <button type="button" onClick={() => {
              void remove();
            }} disabled={busy} className={`${ghostButton} ml-auto text-red-700`}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

export default ManageApp;
