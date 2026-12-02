/**
 * @file PollSection.tsx
 * @description The app-only "points pool" quiz section (formerly the "Name the mascot" poll).
 * It shows a question and named options; a SIGNED-IN attendee account that has linked a pass
 * taps one to answer — ONE chance: the first answer locks the question. A CORRECT answer
 * awards team-weighted points to the attendee's profile (the same points_awards ledger a
 * workshop scan writes to) and shows the pick with a tick; a WRONG answer earns nothing and
 * shows the pick in red. The app never says how many points an answer earned, and the point
 * weights live only in the festival backend (answer_poll), so it cannot reveal the answer.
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
import type { PollOwnAnswer } from "@/lib/public/attendee-api";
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
  /** "choice" (pick an option, default) or "text" (free-text answer, sent anonymously). */
  answerType?: "choice" | "text" | "vote";
  /** Placeholder of the free-text box. */
  placeholder?: string;
}

const OPTION_BASE =
  "w-full rounded-2xl border px-5 py-3 text-left text-base font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60";

function alignClass(alignment?: string): string {
  if (alignment === "center") return "items-center text-center";
  if (alignment === "right") return "items-end text-right";
  return "items-start text-left";
}

/** Red for the attendee's locked WRONG answer. */
const WRONG_RED = "#dc2626";

/**
 * A single option button. `result` paints it as the attendee's locked answer: "correct" in the
 * accent colour with a tick, "wrong" in red with a cross.
 */
function OptionButton({
  label,
  result,
  disabled,
  onClick,
}: {
  label: string;
  result?: "correct" | "wrong";
  disabled?: boolean;
  onClick?: () => void;
}) {
  const style: CSSProperties = result === "correct"
    ? { backgroundColor: "var(--accent)", color: "var(--accent-foreground, #fff)", borderColor: "var(--accent)" }
    : result === "wrong"
      ? { backgroundColor: WRONG_RED, color: "#fff", borderColor: WRONG_RED }
      : { borderColor: "color-mix(in srgb, var(--heading-color) 35%, transparent)" };
  return (
    <button
      type="button"
      className={OPTION_BASE}
      style={style}
      aria-pressed={result !== undefined}
      data-result={result}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="inline-flex w-full items-center justify-between gap-3">
        <span>{label}</span>
        {result === "correct" && <span aria-hidden>✓</span>}
        {result === "wrong" && <span aria-hidden>✕</span>}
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
  explanation,
  children,
}: {
  title?: string;
  question?: string;
  alignment?: string;
  hint?: string;
  /** Revealed once the attendee has answered. */
  explanation?: string;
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
      {explanation && (
        <p
          className="w-full rounded-2xl border px-4 py-3 text-base"
          style={{ borderColor: "color-mix(in srgb, var(--heading-color) 25%, transparent)" }}
          data-testid="poll-explanation"
        >
          {explanation}
        </p>
      )}
    </div>
  );
}

const TEXT_BOX =
  "w-full rounded-2xl border bg-transparent px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60";
const TEXT_BOX_STYLE: CSSProperties = { borderColor: "color-mix(in srgb, var(--heading-color) 35%, transparent)" };
/** The longest free-text quiz answer `answer_poll_text` stores (pool_text_answers); not the survey's limit. */
const POLL_TEXT_ANSWER_MAX = 1000;

/** Non-interactive preview (editor, plain site, or Accounts off). */
function PollStatic({ title, question, alignment, options, hint, answerType, placeholder }: {
  title?: string;
  question?: string;
  alignment?: string;
  options: PollOptionItem[];
  hint?: string;
  answerType: "choice" | "text";
  placeholder?: string;
}) {
  return (
    <PollFrame title={title} question={question} alignment={alignment} hint={hint}>
      {answerType === "text" ? (
        <textarea className={TEXT_BOX} style={TEXT_BOX_STYLE} rows={3} placeholder={placeholder || "Your answer"} disabled />
      ) : (
        options.map((o) => <OptionButton key={o.id} label={o.label} disabled />)
      )}
    </PollFrame>
  );
}

/** Friendly text for an answer_poll / answer_poll_text error code. */
function answerErrorText(err: unknown): string {
  const code = err instanceof Error ? err.message : "";
  if (code.includes("no_pass")) return "Link your festival pass to earn points — open your profile to connect it.";
  if (code.includes("invalid_option") || code.includes("not_text_question")) return "This question is not open right now.";
  if (code.includes("bad_answer")) return "Write an answer first (up to 1,000 characters).";
  if (code.includes("own_team")) return "You can't vote for your own team — pick another option.";
  return "Your answer could not be saved. Please try again.";
}

/** The live, answerable quiz for a signed-in (or about-to-sign-in) attendee. */
function PollLive({
  pollId,
  title,
  question,
  alignment,
  options,
  backend,
  vote = false,
}: {
  pollId: string;
  title?: string;
  question?: string;
  alignment?: string;
  options: PollOptionItem[];
  backend: AppBackendPublic;
  /** A vote (favourite pick) instead of a quiz: changeable, never the voter's own team. */
  vote?: boolean;
}) {
  const attendee = useMemo(() => sharedAttendeeApi(backend), [backend]);
  const accountApi = useMemo(() => sharedAccountApi(backend), [backend]);
  const account = useAttendeeAccount(accountApi);
  // The attendee's standing answer for this pool (a locked quiz answer, or their current
  // vote), or null if not answered.
  const [answer, setAnswer] = useState<PollOwnAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  // An error from the last attempt (the answer itself is shown through `answer`). The app
  // never says how many points an answer earned (owner decision 2026-11-28).
  const [error, setError] = useState<string | null>(null);
  // True once THIS session locked the answer (vs. loading one from before), for the wording.
  const [justAnswered, setJustAnswered] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The option tapped while signed out, submitted automatically once they sign in.
  const pendingRef = useRef<string | null>(null);

  // Load (or clear) the attendee's existing answer whenever the account changes.
  useEffect(() => {
    if (!account) {
      setAnswer(null);
      return;
    }
    let live = true;
    attendee.listPollAnswers().then(
      (answers) => { if (live) setAnswer(answers[pollId] ?? null); },
      () => { /* a failed read just leaves it unanswered; the server still locks */ },
    );
    return () => { live = false; };
  }, [account, attendee, pollId]);

  const submit = useMemo(
    () => async (optionId: string) => {
      setBusy(true);
      setError(null);
      try {
        const result = await attendee.answerPoll(pollId, optionId);
        // correct, wrong or already: a quiz locks on the standing answer; voted: the vote
        // (new or changed) stands until the attendee picks another option.
        setAnswer({ optionId: result.optionId, correct: result.correct, explanation: result.explanation });
        setJustAnswered(result.status !== "already");
      } catch (err) {
        setError(answerErrorText(err));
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
    if (busy) return;
    if (vote ? answer?.optionId === optionId : answer) return; // a quiz locks once answered; a vote can change
    if (!account) {
      pendingRef.current = optionId;
      setSheetOpen(true);
      return;
    }
    void submit(optionId);
  };

  let hint: string;
  if (vote) {
    hint = error
      ?? (answer
        ? justAnswered ? "Thanks for voting! You can change your vote." : "Your vote is in — tap another option to change it."
        : account ? "Tap your favourite. You can't vote for your own team." : "Sign in with your email to vote.");
  } else if (answer) {
    hint = answer.correct
      ? justAnswered ? "Correct! Your answer is locked in." : "Correct — your answer is locked in."
      : justAnswered ? "Wrong answer — this question is now closed." : "Wrong answer — this question is closed.";
  } else if (error) {
    hint = error;
  } else {
    hint = account ? "Tap your answer. You only get one try." : "Sign in with your email to answer and earn points.";
  }

  return (
    <PollFrame title={title} question={question} alignment={alignment} hint={hint} explanation={answer?.explanation}>
      {options.map((o) => (
        <OptionButton
          key={o.id}
          label={o.label}
          result={answer?.optionId === o.id ? (answer.correct ? "correct" : "wrong") : undefined}
          disabled={busy || (!vote && answer !== null && o.id !== answer.optionId)}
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

/**
 * The live free-text question: the attendee writes an answer and sends it ONCE. It is stored
 * anonymously (the organizer reads the answers in /manage → Stats without names) and earns the
 * question's points, which the app never states.
 */
function PollTextLive({
  pollId,
  title,
  question,
  alignment,
  placeholder,
  backend,
}: {
  pollId: string;
  title?: string;
  question?: string;
  alignment?: string;
  placeholder?: string;
  backend: AppBackendPublic;
}) {
  const attendee = useMemo(() => sharedAttendeeApi(backend), [backend]);
  const accountApi = useMemo(() => sharedAccountApi(backend), [backend]);
  const account = useAttendeeAccount(accountApi);
  const [draft, setDraft] = useState("");
  // Set once the attendee has answered (now or before): the question is then closed.
  const [answered, setAnswered] = useState<{ explanation?: string } | null>(null);
  const [justAnswered, setJustAnswered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The answer written while signed out, sent automatically once they sign in.
  const pendingRef = useRef<string | null>(null);

  useEffect(() => {
    if (!account) {
      setAnswered(null);
      return;
    }
    let live = true;
    attendee.listPollAnswers().then(
      (answers) => {
        const own = answers[pollId];
        if (live && own) setAnswered({ explanation: own.explanation });
      },
      () => { /* a failed read just leaves it open; the server still locks */ },
    );
    return () => { live = false; };
  }, [account, attendee, pollId]);

  const send = useMemo(
    () => async (text: string) => {
      setBusy(true);
      setError(null);
      try {
        const result = await attendee.answerPollText(pollId, text);
        setAnswered({ explanation: result.explanation });
        setJustAnswered(result.status === "answered");
        setDraft("");
      } catch (err) {
        setError(answerErrorText(err));
      } finally {
        setBusy(false);
      }
    },
    [attendee, pollId],
  );

  useEffect(() => {
    if (!account) return;
    setSheetOpen(false);
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) void send(pending);
  }, [account, send]);

  const onSend = () => {
    const text = draft.trim();
    if (busy || answered || !text) return;
    if (!account) {
      pendingRef.current = text;
      setSheetOpen(true);
      return;
    }
    void send(text);
  };

  const hint = answered
    ? justAnswered ? "Thanks! Your answer was sent anonymously." : "You already answered this question."
    : error ?? (account ? "Your answer is sent anonymously. You can answer once." : "Sign in with your email to answer and earn points.");

  return (
    <PollFrame title={title} question={question} alignment={alignment} hint={hint} explanation={answered?.explanation}>
      {!answered && (
        <>
          <textarea
            className={TEXT_BOX}
            style={TEXT_BOX_STYLE}
            rows={3}
            maxLength={POLL_TEXT_ANSWER_MAX}
            placeholder={placeholder || "Your answer"}
            value={draft}
            disabled={busy}
            onChange={(e) => { setDraft(e.target.value); }}
            aria-label={question || "Your answer"}
          />
          <button
            type="button"
            className={OPTION_BASE + " text-center"}
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-foreground, #fff)", borderColor: "var(--accent)" }}
            disabled={busy || draft.trim().length === 0}
            onClick={onSend}
          >
            {busy ? "Sending…" : "Send answer"}
          </button>
        </>
      )}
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
  answerType = "choice",
  placeholder,
}: PollSectionProps) {
  const isText = answerType === "text";
  if (!isText && options.length === 0) return null;
  if (!isPreview && accountsEnabled && backend !== null && pollId) {
    return isText
      ? <PollTextLive pollId={pollId} title={title} question={question} alignment={alignment} placeholder={placeholder} backend={backend} />
      : <PollLive pollId={pollId} title={title} question={question} alignment={alignment} options={options} backend={backend} vote={answerType === "vote"} />;
  }
  const hint = accountsEnabled ? undefined : "Answering opens when the Accounts feature is on.";
  return (
    <PollStatic
      title={title}
      question={question}
      alignment={alignment}
      options={options}
      hint={isPreview ? undefined : hint}
      answerType={isText ? "text" : "choice"}
      placeholder={placeholder}
    />
  );
}
