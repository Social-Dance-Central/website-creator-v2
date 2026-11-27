/**
 * @file PollSection.tsx
 * @description The app-only "poll" section ("Name the mascot"). It shows a question
 * and named options; a SIGNED-IN attendee account taps one to vote, and may tap
 * another to change it. Votes are stored in the festival's own backend (poll_votes,
 * schema 31) straight from the attendee's session under row-level security — the same
 * direct-to-Supabase path the bookmarks use, no server.js endpoint. Results are
 * admin-only (the /manage Stats tab); a voter only ever sees their own choice.
 *
 * Voting needs the Accounts plugin (an emailed-code sign-in). When a signed-out
 * attendee taps an option, the real account sign-in sheet opens (the "pop-up"); once
 * they are in, their intended vote is recorded. In the editor preview, on a plain
 * site, or with Accounts off, the section renders a non-interactive preview of the
 * question and options. Export-safe (src/components/public).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import type { PollOptionItem } from "@/lib/public/section-items";
import { sharedAttendeeApi } from "@/lib/public/attendee-api";
import { sharedAccountApi } from "@/lib/public/attendee-account";
import { useAttendeeAccount } from "@/hooks/public/use-attendee-account";
import { APP_ITEM_TITLE_CLASS, APP_ITEM_TITLE_STYLE } from "@/lib/public/festival-style";
import { AccountSheet } from "@/components/public/account/AccountSheet";

interface PollSectionProps {
  pollId?: string;
  question?: string;
  title?: string;
  alignment?: string;
  options: PollOptionItem[];
  backend: AppBackendPublic | null;
  accountsEnabled: boolean;
  isPreview?: boolean;
}

const OPTION_BASE =
  "w-full rounded-2xl border px-5 py-3 text-left text-base font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60";

function alignClass(alignment?: string): string {
  if (alignment === "center") return "items-center text-center";
  if (alignment === "right") return "items-end text-right";
  return "items-start text-left";
}

/** A single option button; `selected` paints it as the attendee's current choice. */
function OptionButton({
  label,
  selected,
  disabled,
  onClick,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const style: CSSProperties = selected
    ? { backgroundColor: "var(--accent)", color: "var(--accent-foreground, #fff)", borderColor: "var(--accent)" }
    : { borderColor: "color-mix(in srgb, var(--heading-color) 35%, transparent)" };
  return (
    <button type="button" className={OPTION_BASE} style={style} aria-pressed={selected} disabled={disabled} onClick={onClick}>
      <span className="inline-flex w-full items-center justify-between gap-3">
        <span>{label}</span>
        {selected && <span aria-hidden>✓</span>}
      </span>
    </button>
  );
}

/** Shared frame: the optional title, the question and a hint line under the options. */
function PollFrame({
  title,
  question,
  alignment,
  hint,
  children,
}: {
  title?: string;
  question?: string;
  alignment?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={`mx-auto flex w-full max-w-lg flex-col gap-3 ${alignClass(alignment)}`}>
      {title && (
        <h3 className={APP_ITEM_TITLE_CLASS} style={APP_ITEM_TITLE_STYLE}>
          {title}
        </h3>
      )}
      {question && <p className="text-base font-medium opacity-90">{question}</p>}
      <div className="flex w-full flex-col gap-2">{children}</div>
      {hint && <p className="text-base opacity-70">{hint}</p>}
    </div>
  );
}

/** Non-interactive preview (editor, plain site, or Accounts off). */
function PollStatic({ title, question, alignment, options, hint }: {
  title?: string;
  question?: string;
  alignment?: string;
  options: PollOptionItem[];
  hint?: string;
}) {
  return (
    <PollFrame title={title} question={question} alignment={alignment} hint={hint}>
      {options.map((o) => (
        <OptionButton key={o.id} label={o.label} selected={false} disabled />
      ))}
    </PollFrame>
  );
}

/** The live, vote-able poll for a signed-in (or about-to-sign-in) attendee. */
function PollLive({
  pollId,
  title,
  question,
  alignment,
  options,
  backend,
}: {
  pollId: string;
  title?: string;
  question?: string;
  alignment?: string;
  options: PollOptionItem[];
  backend: AppBackendPublic;
}) {
  const attendee = useMemo(() => sharedAttendeeApi(backend), [backend]);
  const accountApi = useMemo(() => sharedAccountApi(backend), [backend]);
  const account = useAttendeeAccount(accountApi);
  const [myVote, setMyVote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The option tapped while signed out, cast automatically once they sign in.
  const pendingRef = useRef<string | null>(null);

  // Load (or clear) the attendee's current vote whenever the account changes.
  useEffect(() => {
    if (!account) {
      setMyVote(null);
      return;
    }
    let live = true;
    attendee.listPollVotes().then(
      (votes) => { if (live) setMyVote(votes[pollId] ?? null); },
      () => { /* a failed read just leaves no pre-selection */ },
    );
    return () => { live = false; };
  }, [account, attendee, pollId]);

  const cast = useMemo(
    () => async (optionId: string) => {
      const previous = myVote;
      setBusy(true);
      setError(null);
      setMyVote(optionId); // optimistic
      try {
        await attendee.castPollVote(pollId, optionId);
      } catch {
        setMyVote(previous);
        setError("Your vote could not be saved. Please try again.");
      } finally {
        setBusy(false);
      }
    },
    [attendee, pollId, myVote],
  );

  // When the attendee signs in from the sheet, close it and record the vote they wanted.
  useEffect(() => {
    if (!account) return;
    setSheetOpen(false);
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) void cast(pending);
  }, [account, cast]);

  const onPick = (optionId: string) => {
    if (busy) return;
    if (!account) {
      pendingRef.current = optionId;
      setSheetOpen(true);
      return;
    }
    if (optionId === myVote) return;
    void cast(optionId);
  };

  const hint = error
    ? error
    : account
      ? myVote
        ? "Thanks for voting — tap another option to change your pick."
        : "Tap an option to cast your vote."
      : "Sign in with your email to vote.";

  return (
    <PollFrame title={title} question={question} alignment={alignment} hint={hint}>
      {options.map((o) => (
        <OptionButton key={o.id} label={o.label} selected={o.id === myVote} disabled={busy} onClick={() => { onPick(o.id); }} />
      ))}
      {sheetOpen && (
        <AccountSheet
          api={accountApi}
          account={account}
          linkToken={null}
          initialError={null}
          teams={[]}
          onClose={() => {
            pendingRef.current = null;
            setSheetOpen(false);
          }}
        />
      )}
    </PollFrame>
  );
}

export default function PollSection({
  pollId,
  question,
  title,
  alignment,
  options,
  backend,
  accountsEnabled,
  isPreview = false,
}: PollSectionProps) {
  if (options.length === 0) return null;
  if (!isPreview && accountsEnabled && backend !== null && pollId) {
    return <PollLive pollId={pollId} title={title} question={question} alignment={alignment} options={options} backend={backend} />;
  }
  const hint = accountsEnabled ? undefined : "Voting opens when the Accounts feature is on.";
  return <PollStatic title={title} question={question} alignment={alignment} options={options} hint={isPreview ? undefined : hint} />;
}
