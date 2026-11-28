/**
 * @file PollSection.tsx
 * @description The app-only "points pool" quiz section (formerly the "Name the mascot" poll).
 * It shows a question and named options; a SIGNED-IN attendee account that has linked a pass
 * taps one to answer. A CORRECT answer awards team-weighted points to the attendee's profile
 * — the same points_awards ledger a workshop scan writes to — and LOCKS. A WRONG answer earns
 * nothing and does not lock, so they can try again (the quiz points them to hints). The point
 * weights live only in the festival backend (answer_poll), so the app is never told which
 * option is correct and cannot reveal it.
 *
 * Answering needs the Accounts plugin (an emailed-code sign-in) and a linked pass. When a
 * signed-out attendee taps an option, the account sign-in sheet opens; once they are in,
 * their intended answer is submitted. In the editor preview, on a plain site, or with
 * Accounts off, the section renders a non-interactive preview. Export-safe
 * (src/components/public).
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

/** A single option button; `selected` paints it as the attendee's locked correct answer. */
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

/** The live, answerable quiz for a signed-in (or about-to-sign-in) attendee. */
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
  // The attendee's locked-in CORRECT answer for this pool (option id), or null if not solved.
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Feedback after an attempt: "correct" (with points) or "wrong"/"error" message.
  const [feedback, setFeedback] = useState<{ kind: "correct" | "wrong" | "error"; points?: number; text?: string } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The option tapped while signed out, submitted automatically once they sign in.
  const pendingRef = useRef<string | null>(null);

  // Load (or clear) the attendee's existing SOLVED answer whenever the account changes.
  useEffect(() => {
    if (!account) {
      setAnswer(null);
      return;
    }
    let live = true;
    attendee.listPollVotes().then(
      (answers) => { if (live) setAnswer(answers[pollId] ?? null); },
      () => { /* a failed read just leaves it unsolved */ },
    );
    return () => { live = false; };
  }, [account, attendee, pollId]);

  const submit = useMemo(
    () => async (optionId: string) => {
      setBusy(true);
      setFeedback(null);
      try {
        const result = await attendee.answerPoll(pollId, optionId);
        if (result.status === "wrong") {
          setFeedback({ kind: "wrong" });
        } else {
          // "correct" or "already": lock on the standing choice.
          setAnswer(result.optionId);
          if (result.status === "correct") setFeedback({ kind: "correct", points: result.points });
        }
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        setFeedback({
          kind: "error",
          text: code.includes("no_pass")
            ? "Link your festival pass to earn points — open your profile to connect it."
            : code.includes("invalid_option")
              ? "That option is no longer available."
              : "Your answer could not be saved. Please try again.",
        });
      } finally {
        setBusy(false);
      }
    },
    [attendee, pollId],
  );

  // When the attendee signs in from the sheet, close it and submit the answer they wanted.
  useEffect(() => {
    if (!account) return;
    setSheetOpen(false);
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) void submit(pending);
  }, [account, submit]);

  const onPick = (optionId: string) => {
    if (busy || answer) return; // locked once solved
    if (!account) {
      pendingRef.current = optionId;
      setSheetOpen(true);
      return;
    }
    void submit(optionId);
  };

  let hint: string;
  if (answer) {
    hint = feedback?.kind === "correct" && feedback.points
      ? `Correct! You earned +${String(feedback.points)} points. Locked in.`
      : "Solved — your answer is locked.";
  } else if (feedback?.kind === "wrong") {
    hint = "Not quite — check the hints and try again.";
  } else if (feedback?.kind === "error") {
    hint = feedback.text ?? "Please try again.";
  } else {
    hint = account ? "Tap your answer." : "Sign in with your email to answer and earn points.";
  }

  return (
    <PollFrame title={title} question={question} alignment={alignment} hint={hint}>
      {options.map((o) => (
        <OptionButton
          key={o.id}
          label={o.label}
          selected={o.id === answer}
          disabled={busy || (answer !== null && o.id !== answer)}
          onClick={() => { onPick(o.id); }}
        />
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
  const hint = accountsEnabled ? undefined : "Answering opens when the Accounts feature is on.";
  return <PollStatic title={title} question={question} alignment={alignment} options={options} hint={isPreview ? undefined : hint} />;
}
