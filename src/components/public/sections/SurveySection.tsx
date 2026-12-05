/**
 * @file SurveySection.tsx
 * @description The app-only "survey" section: an introduction, then one step (section) of
 * questions at a time with Previous / Next / Submit and a progress bar, then a closing
 * message. Question kinds, conditions and validation come from `@/lib/public/survey`: every
 * visible required question (and every item of a required matrix; N/A counts) must be
 * answered before moving on, hidden questions are never required nor sent, and the answers
 * are kept on the device while answering, so a reload or a step back loses nothing.
 *
 * No sign-in is asked (owner decision: an anonymous survey must not start with a log-in).
 * The answers go through the attendee's session — the anonymous one the app gives every
 * phone, or their account if they are signed in — once per session; the backend
 * (`submit_survey`, festival schema 40) stores them WITHOUT the author. The closing message
 * always says the attendee won the survey's point for their house; the backend only RECORDS
 * it (on the survey's own tally, not the live scoreboard) for a signed-in account with a
 * linked pass, the first time. Where the session stands (`survey_status`: already answered,
 * closed, or full at 5000 responses, festival schema 42) is read before the first question for
 * every session, anonymous included: on load when the phone already has a session, and on Start
 * otherwise (so merely viewing the page never opens one). A survey published closed
 * (`open: false`) says so up front, without asking the backend. Submit ignores a second tap
 * while the first is on its way.
 *
 * Moving between steps scrolls back to the top of the survey (after the new step renders).
 * In the editor preview the survey is fully navigable and "submits" without sending
 * anything, so the organizer can walk through it. Export-safe (src/components/public).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { sharedAttendeeApi, type SurveyStatus } from "@/lib/public/attendee-api";
import { sharedAccountApi } from "@/lib/public/attendee-account";
import { useAttendeeAccount } from "@/hooks/public/use-attendee-account";
import { APP_ITEM_TITLE_CLASS, APP_ITEM_TITLE_STYLE } from "@/lib/public/festival-style";
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";
import {
  SURVEY_TEXT_ANSWER_MAX,
  OTHER_SUFFIX,
  SURVEY_NA,
  allQuestions,
  isQuestionVisible,
  missingAnswers,
  readSurveyDefinition,
  scaleLabels,
  submittableAnswers,
  type SurveyAnswers,
  type SurveyDefinition,
  type SurveyQuestion,
  type SurveyRating,
} from "@/lib/public/survey";

export interface SurveySectionProps {
  surveyId?: string;
  /** The section's raw `steps` (parsed here, inside the lazy chunk, by readSurveyDefinition). */
  steps: unknown;
  /** Introduction heading and text (shown before the first step). */
  title?: string;
  intro?: string;
  closingTitle?: string;
  closing?: string;
  /** Shown after submitting; `{points}` and `{team}` are filled in. */
  rewardNote?: string;
  startLabel?: string;
  submitLabel?: string;
  /** Team points per submission (the backend's copy decides; used for the preview). */
  points?: number;
  /** The survey's `open` switch as published; false = closed before anyone starts. */
  open?: boolean;
  backend: AppBackendPublic | null;
  accountsEnabled: boolean;
  isPreview?: boolean;
}

const BORDER = "color-mix(in srgb, var(--heading-color) 35%, transparent)";
const SOFT_BORDER = "color-mix(in srgb, var(--heading-color) 20%, transparent)";
const ACCENT: CSSProperties = { backgroundColor: "var(--accent)", color: "var(--accent-foreground, #fff)", borderColor: "var(--accent)" };
const ERROR_RED = "#dc2626";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
const PRIMARY_BUTTON = `rounded-2xl border px-5 py-3 text-base font-semibold transition-opacity disabled:opacity-60 ${FOCUS}`;
const GHOST_BUTTON = `rounded-2xl border px-5 py-3 text-base font-semibold disabled:opacity-40 ${FOCUS}`;
const TEXT_BOX = `w-full rounded-2xl border bg-transparent px-4 py-3 text-base ${FOCUS}`;

const DEFAULT_REWARD = "+{points} point for {team}!";

function fillReward(template: string, points: number, team: string | null): string {
  return template.replace(/\{points\}/g, String(points)).replace(/\{team\}/g, team ?? "your house");
}

/** Multi-line plain text as paragraphs. */
function Paragraphs({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return (
    <div className={`flex flex-col gap-3 ${className ?? ""}`}>
      {text.split(/\n\s*\n/).map((p, i) => (
        <p key={i} className="whitespace-pre-line text-base">{p.trim()}</p>
      ))}
    </div>
  );
}

function scrollToElement(el: HTMLElement | null, block: ScrollLogicalPosition): void {
  if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block, behavior: "smooth" });
}

/** Room left above the survey for the app's sticky header. */
const HEADER_ROOM = 88;

/**
 * Bring the top of `el` back into view: scrolls whichever box actually scrolls (the app can
 * scroll a panel rather than the window), leaving room for the sticky header. Instant, so a
 * long step swapping for a shorter one cannot cut it short.
 */
function scrollToTopOf(el: HTMLElement | null): void {
  if (!el || typeof window === "undefined") return;
  for (let box = el.parentElement; box && box !== document.body && box !== document.documentElement; box = box.parentElement) {
    const overflowY = window.getComputedStyle(box).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && box.scrollHeight > box.clientHeight) {
      const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - HEADER_ROOM;
      if (typeof box.scrollTo === "function") box.scrollTo({ top: Math.max(0, top) });
      else box.scrollTop = Math.max(0, top);
      return;
    }
  }
  const top = el.getBoundingClientRect().top + window.scrollY - HEADER_ROOM;
  if (typeof window.scrollTo === "function") {
    try { window.scrollTo({ top: Math.max(0, top) }); } catch { /* jsdom */ }
  }
}

// ── Draft kept on the device ─────────────────────────────────────────────────

interface Draft {
  step: number;
  answers: SurveyAnswers;
}

function draftKey(surveyId: string): string {
  return `sdc-survey-draft:${surveyId}`;
}

function loadDraft(surveyId: string): Draft | null {
  try {
    const raw = readStorageString(draftKey(surveyId));
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown> | null) : null;
    const answers = parsed?.answers;
    if (typeof answers !== "object" || answers === null || Array.isArray(answers)) return null;
    return { step: typeof parsed?.step === "number" ? parsed.step : 0, answers: answers as SurveyAnswers };
  } catch {
    return null;
  }
}

/** Keep (or with null, forget) the draft; private mode or full storage just keeps nothing. */
function saveDraft(surveyId: string, draft: Draft | null): void {
  if (draft) writeStorageString(draftKey(surveyId), JSON.stringify(draft));
  else removeStorageItem(draftKey(surveyId));
}

// ── Answer controls ──────────────────────────────────────────────────────────

function ChoiceRow({ label, selected, multiple, disabled, onClick }: {
  label: string;
  selected: boolean;
  multiple: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-base font-medium disabled:opacity-50 ${FOCUS}`}
      style={selected ? ACCENT : { borderColor: BORDER }}
    >
      <span
        aria-hidden
        className={`flex h-5 w-5 shrink-0 items-center justify-center border-2 text-sm leading-none ${multiple ? "rounded-[3px]" : "rounded-full"}`}
        style={{ borderColor: "currentColor" }}
      >
        {selected ? (multiple ? "✓" : "●") : ""}
      </span>
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

function ScaleButtons({ value, min, max, allowNa, onChange, label }: {
  value: SurveyRating | undefined;
  min: number;
  max: number;
  allowNa: boolean;
  onChange: (v: SurveyRating) => void;
  label: string;
}) {
  const scores = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  // N/A sits in the same row as the scores (one row per matrix line stays compact), a bit wider.
  // A 0–10 score wraps into two rows of six (0–5, 6–10) so each stays a thumb-sized target.
  const perRow = scores.length > 6 ? 6 : scores.length;
  const columns = `repeat(${String(perRow)}, minmax(0, 1fr))${allowNa ? " minmax(0, 1.3fr)" : ""}`;
  const cell = `flex h-11 items-center justify-center rounded-xl border text-base font-semibold tabular-nums ${FOCUS}`;
  return (
    <div role="radiogroup" aria-label={label} className="grid w-full gap-1.5" style={{ gridTemplateColumns: columns }}>
      {scores.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={String(n)}
          onClick={() => { onChange(n); }}
          className={cell}
          style={value === n ? ACCENT : { borderColor: BORDER }}
        >
          {n}
        </button>
      ))}
      {allowNa && (
        <button
          type="button"
          role="radio"
          aria-checked={value === SURVEY_NA}
          onClick={() => { onChange(SURVEY_NA); }}
          className={cell}
          style={value === SURVEY_NA ? ACCENT : { borderColor: SOFT_BORDER, borderStyle: "dashed" }}
        >
          N/A
        </button>
      )}
    </div>
  );
}

function ScaleLegend({ question, min, max }: { question: SurveyQuestion; min: number; max: number }) {
  const [low, high] = scaleLabels(question);
  return (
    <p className="flex justify-between gap-3 text-base opacity-70">
      <span>{`${String(min)} = ${low}`}</span>
      <span className="text-right">{`${String(max)} = ${high}`}</span>
    </p>
  );
}

function QuestionField({ question, answers, onAnswer, error, otherKeyTaken = false }: {
  question: SurveyQuestion;
  answers: SurveyAnswers;
  onAnswer: (key: string, value: SurveyAnswers[string] | undefined) => void;
  error: boolean;
  /** `<id>__other` is another question's id: no Other text field (that question owns the key). */
  otherKeyTaken?: boolean;
}) {
  const value = answers[question.id];
  let control: ReactNode = null;
  switch (question.type) {
    case "single":
    case "multiple": {
      const multiple = question.type === "multiple";
      const picked = multiple ? (Array.isArray(value) ? value : []) : typeof value === "string" ? [value] : [];
      const atMax = multiple && question.max !== undefined && picked.length >= question.max;
      const otherPicked = question.options.some((o) => o.other && picked.includes(o.id));
      const otherKey = question.id + OTHER_SUFFIX;
      control = (
        <div role={multiple ? "group" : "radiogroup"} aria-label={question.label} className="flex w-full flex-col gap-2">
          {multiple && question.max !== undefined && (
            <p className="text-base opacity-70">{`Choose up to ${String(question.max)}.`}</p>
          )}
          {question.options.map((o) => {
            const selected = picked.includes(o.id);
            return (
              <ChoiceRow
                key={o.id}
                label={o.label}
                selected={selected}
                multiple={multiple}
                disabled={!selected && atMax}
                onClick={() => {
                  if (!multiple) { onAnswer(question.id, o.id); return; }
                  onAnswer(question.id, selected ? picked.filter((id) => id !== o.id) : [...picked, o.id]);
                }}
              />
            );
          })}
          {otherPicked && !otherKeyTaken && (
            <input
              type="text"
              className={TEXT_BOX}
              style={{ borderColor: BORDER }}
              maxLength={SURVEY_TEXT_ANSWER_MAX}
              placeholder="Please tell us more"
              aria-label={`${question.label} — other`}
              value={typeof answers[otherKey] === "string" ? answers[otherKey] : ""}
              onChange={(e) => { onAnswer(otherKey, e.target.value); }}
            />
          )}
        </div>
      );
      break;
    }
    case "rating":
    case "nps": {
      const min = question.type === "nps" ? 0 : 1;
      const max = question.type === "nps" ? 10 : 5;
      control = (
        <div className="flex w-full flex-col gap-2">
          <ScaleButtons
            value={typeof value === "number" || value === SURVEY_NA ? value : undefined}
            min={min}
            max={max}
            allowNa={question.type === "rating" && question.allowNa}
            onChange={(v) => { onAnswer(question.id, v); }}
            label={question.label}
          />
          <ScaleLegend question={question} min={min} max={max} />
        </div>
      );
      break;
    }
    case "matrix": {
      const row = typeof value === "object" && !Array.isArray(value) ? value : {};
      control = (
        <div className="flex w-full flex-col gap-4">
          <ScaleLegend question={question} min={1} max={5} />
          {question.items.map((item) => (
            <div key={item.id} className="flex w-full flex-col gap-2 border-t pt-3" style={{ borderColor: SOFT_BORDER }}>
              <p className="text-base font-medium">{item.label}</p>
              <ScaleButtons
                value={row[item.id]}
                min={1}
                max={5}
                allowNa={question.allowNa}
                onChange={(v) => { onAnswer(question.id, { ...row, [item.id]: v }); }}
                label={item.label}
              />
            </div>
          ))}
        </div>
      );
      break;
    }
    case "text":
      control = (
        <textarea
          className={TEXT_BOX}
          style={{ borderColor: BORDER }}
          rows={4}
          maxLength={SURVEY_TEXT_ANSWER_MAX}
          placeholder={question.placeholder ?? "Your answer (optional)"}
          aria-label={question.label}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => { onAnswer(question.id, e.target.value); }}
        />
      );
      break;
  }
  return (
    <fieldset
      id={`survey-q-${question.id}`}
      data-testid={`survey-question-${question.id}`}
      className="flex w-full flex-col gap-3 rounded-2xl border p-4"
      style={{ borderColor: error ? ERROR_RED : SOFT_BORDER }}
    >
      <legend className="sr-only">{question.label}</legend>
      <p className="text-base font-semibold" aria-hidden>
        {question.label}
        {question.required && <span style={{ color: ERROR_RED }}> *</span>}
      </p>
      {question.help && <p className="text-base opacity-70">{question.help}</p>}
      {control}
      {error && (
        <p className="text-base font-medium" style={{ color: ERROR_RED }} role="alert">
          {question.type === "matrix" ? "Please rate every line (N/A is fine)." : "Please answer this question."}
        </p>
      )}
    </fieldset>
  );
}

// ── The survey ───────────────────────────────────────────────────────────────

const CLOSED_NOTE = "This survey is closed. Thank you!";
const FULL_NOTE = "This survey is no longer taking answers. Thank you!";

function submitErrorText(err: unknown): string {
  const code = err instanceof Error ? err.message : "";
  if (code.includes("survey_closed")) return "This survey is closed.";
  if (code.includes("survey_full")) return "This survey is no longer taking answers.";
  if (code.includes("bad_answers")) return "Please answer at least one question.";
  // Answers were sent but none matches the published survey: this page is an older copy.
  if (code.includes("stale_answers")) return "This survey has changed. Please reload the page and answer again.";
  return "The survey could not be sent. Check your connection and try again — your answers are kept.";
}

type Phase = "intro" | "steps" | "done";

export default function SurveySection({
  surveyId,
  steps: rawSteps,
  title,
  intro,
  closingTitle,
  closing,
  rewardNote,
  startLabel,
  submitLabel,
  points = 1,
  open,
  backend,
  accountsEnabled,
  isPreview = false,
}: SurveySectionProps) {
  const closed = open === false;
  // No sign-in needed: any attendee session can answer once the app has a backend.
  const live = !isPreview && backend !== null && Boolean(surveyId);
  const attendee = useMemo(() => (backend && live ? sharedAttendeeApi(backend) : null), [live, backend]);
  // Read so a sign-in or sign-out re-checks where the new session stands.
  const accountApi = useMemo(() => (backend && live && accountsEnabled ? sharedAccountApi(backend) : null), [live, backend, accountsEnabled]);
  const account = useAttendeeAccount(accountApi);
  const definition = useMemo<SurveyDefinition>(() => readSurveyDefinition({ steps: rawSteps }), [rawSteps]);
  const steps = definition.steps;
  // Question ids, so an Other text field never writes another question's answer (as the backend).
  const questionIds = useMemo(() => new Set(allQuestions(definition).map((q) => q.id)), [definition]);

  const [phase, setPhase] = useState<Phase>("intro");
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<SurveyAnswers>({});
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  // Set synchronously on the first Submit tap: two taps in one frame both see `busy` false.
  const sending = useRef(false);
  // The same for Start: one status check at a time, so an older answer never lands after a
  // newer one (a late `open` must not show the questions after `full`).
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [standing, setStanding] = useState<SurveyStatus | null>(null);
  const [result, setResult] = useState<{ team: string | null; already: boolean } | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  // Bumped on every move between screens; the effect below scrolls once the new one rendered.
  const [moves, setMoves] = useState(0);
  useEffect(() => {
    if (moves > 0) scrollToTopOf(topRef.current);
  }, [moves]);
  // The latest answers and definition for `send`, which must stay stable across renders
  // (the renderer parses a fresh definition object on every render).
  const latest = useRef({ definition, answers });
  latest.current = { definition, answers };

  // Restore an unfinished draft (client only, after hydration).
  useEffect(() => {
    if (!surveyId || typeof window === "undefined") return;
    const draft = loadDraft(surveyId);
    if (draft) {
      setAnswers(draft.answers);
      setStepIndex(Math.min(Math.max(0, draft.step), Math.max(0, steps.length - 1)));
    }
  }, [surveyId, steps.length]);

  const updateAnswers = useCallback((next: SurveyAnswers, step: number) => {
    setAnswers(next);
    if (surveyId && typeof window !== "undefined") saveDraft(surveyId, { step, answers: next });
  }, [surveyId]);

  // This session's standing with the survey (any trusted session may ask, schema 40).
  const loadStanding = useCallback(async (): Promise<SurveyStatus | null> => {
    if (!attendee || !surveyId) return null;
    try {
      const s = await attendee.surveyStatus(surveyId);
      setStanding(s);
      return s;
    } catch {
      return null; // a failed read doesn't block answering; submit_survey still decides
    }
  }, [attendee, surveyId]);

  useEffect(() => {
    if (!attendee || closed) return;
    // Only a session the phone already has (anonymous or an account); without one, Start asks.
    if (!attendee.session) { setStanding(null); return; }
    void loadStanding();
  }, [account, attendee, closed, loadStanding]);

  const scrollTop = () => { setMoves((n) => n + 1); };

  const begin = useCallback(async () => {
    if (startingRef.current) return; // a check is already running
    setError(null);
    if (closed) return; // the intro explains
    startingRef.current = true;
    setStarting(true);
    try {
      // Every session is checked before the first question (this opens one if the phone had none).
      const s = live ? await loadStanding() : null;
      if (live && s === null) {
        // The check failed (offline, backend down): stay on the introduction, Start retries.
        setError("Could not check the survey. Check your connection and try again.");
        return;
      }
      if (s?.status === "submitted") {
        setResult({ team: s.team, already: true });
        setPhase("done");
        scrollTop();
        return;
      }
      if (s?.status === "closed" || s?.status === "full") return; // the intro explains
      setPhase("steps");
      scrollTop();
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [live, closed, loadStanding]);

  const send = useCallback(async () => {
    setError(null);
    if (!live || !attendee || !surveyId) {
      // Editor preview: walk through to the closing message without sending.
      setResult({ team: null, already: false });
      setPhase("done");
      scrollTop();
      return;
    }
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const r = await attendee.submitSurvey(surveyId, submittableAnswers(latest.current.definition, latest.current.answers));
      saveDraft(surveyId, null);
      setResult({ team: r.team, already: r.status === "already" });
      setStanding({ status: "submitted", team: r.team, points: r.points });
      setPhase("done");
      scrollTop();
    } catch (err) {
      setError(submitErrorText(err));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [live, attendee, surveyId]);

  const onStart = () => { void begin(); };

  const step = steps[stepIndex];
  const missing = step ? missingAnswers(definition, step, answers) : [];
  const isLast = stepIndex >= steps.length - 1;

  const onNext = () => {
    if (missing.length > 0) {
      setShowErrors(true);
      scrollToElement(document.getElementById(`survey-q-${missing[0] ?? ""}`), "center");
      return;
    }
    setShowErrors(false);
    if (isLast) {
      void send();
      return;
    }
    const next = stepIndex + 1;
    setStepIndex(next);
    if (surveyId && typeof window !== "undefined") saveDraft(surveyId, { step: next, answers });
    scrollTop();
  };

  const onPrevious = () => {
    setShowErrors(false);
    setError(null);
    if (stepIndex === 0) { setPhase("intro"); scrollTop(); return; }
    const prev = stepIndex - 1;
    setStepIndex(prev);
    if (surveyId && typeof window !== "undefined") saveDraft(surveyId, { step: prev, answers });
    scrollTop();
  };

  if (steps.length === 0 && !intro && !title) return null;

  let body: ReactNode;
  if (phase === "done") {
    // Always the survey's point for the attendee's house (by name when the backend knows it);
    // whether it is recorded is the backend's business (account + pass, first time).
    const reward = result && points > 0 ? fillReward(rewardNote || DEFAULT_REWARD, points, result.team) : null;
    body = (
      <div className="flex w-full flex-col gap-4" data-testid="survey-done">
        {closingTitle && <h3 className={APP_ITEM_TITLE_CLASS} style={APP_ITEM_TITLE_STYLE}>{closingTitle}</h3>}
        {result?.already && <p className="text-base font-semibold">You already sent this survey — thank you!</p>}
        {reward && (
          <p className="rounded-2xl border px-4 py-3 text-base font-semibold" style={ACCENT} data-testid="survey-reward">{reward}</p>
        )}
        <Paragraphs text={closing} />
        {!live && <p className="text-base opacity-70">Preview — nothing was sent.</p>}
      </div>
    );
  } else if (phase === "steps" && step) {
    const visible = step.questions.filter((q) => isQuestionVisible(definition, q, answers));
    const progress = Math.round(((stepIndex + 1) / steps.length) * 100);
    body = (
      <div className="flex w-full flex-col gap-4" data-testid="survey-step">
        <div className="flex w-full flex-col gap-2">
          <p className="text-base font-medium opacity-70">{`Section ${String(stepIndex + 1)} of ${String(steps.length)}`}</p>
          <div
            className="h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: SOFT_BORDER }}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="Survey progress"
          >
            <div className="h-full rounded-full" style={{ width: `${String(progress)}%`, backgroundColor: "var(--accent)" }} />
          </div>
        </div>
        {step.title && <h3 className={APP_ITEM_TITLE_CLASS} style={APP_ITEM_TITLE_STYLE}>{step.title}</h3>}
        <Paragraphs text={step.intro} />
        {visible.map((q) => (
          <QuestionField
            key={q.id}
            question={q}
            answers={answers}
            error={showErrors && missing.includes(q.id)}
            otherKeyTaken={questionIds.has(q.id + OTHER_SUFFIX)}
            onAnswer={(key, value) => {
              const next = Object.fromEntries(Object.entries(answers).filter(([k]) => k !== key));
              if (value !== undefined) next[key] = value;
              updateAnswers(next, stepIndex);
            }}
          />
        ))}
        {showErrors && missing.length > 0 && (
          <p className="text-base font-medium" style={{ color: ERROR_RED }}>Please answer the questions marked in red.</p>
        )}
        {isLast && (
          <p className="text-base opacity-70">Your answers are sent anonymously — they are never linked to your profile.</p>
        )}
        {error && <p className="text-base font-medium" style={{ color: ERROR_RED }} role="alert">{error}</p>}
        <div className="flex w-full items-center justify-between gap-3">
          <button type="button" className={GHOST_BUTTON} style={{ borderColor: BORDER }} onClick={onPrevious} disabled={busy}>
            Previous
          </button>
          <button type="button" className={PRIMARY_BUTTON} style={ACCENT} onClick={onNext} disabled={busy}>
            {isLast ? (busy ? "Sending…" : submitLabel || "Submit") : "Next"}
          </button>
        </div>
      </div>
    );
  } else {
    let note: string | null = null;
    // A survey published closed says so first, even before the app has a backend.
    if (closed) note = CLOSED_NOTE;
    else if (!isPreview && backend === null) note = "The survey opens once the festival app is connected.";
    else if (standing?.status === "closed") note = CLOSED_NOTE;
    else if (standing?.status === "full") note = FULL_NOTE;
    else if (standing?.status === "submitted") note = "You already sent this survey — thank you!";
    const blocked = (!isPreview && backend === null) || closed || standing?.status === "closed" || standing?.status === "full";
    body = (
      <div className="flex w-full flex-col gap-4" data-testid="survey-intro">
        {title && <h3 className={APP_ITEM_TITLE_CLASS} style={APP_ITEM_TITLE_STYLE}>{title}</h3>}
        <Paragraphs text={intro} />
        {note && <p className="text-base opacity-70">{note}</p>}
        {error && <p className="text-base font-medium" style={{ color: ERROR_RED }} role="alert">{error}</p>}
        {steps.length > 0 && !blocked && (
          <button type="button" className={`${PRIMARY_BUTTON} self-start`} style={ACCENT} onClick={onStart} disabled={starting} aria-busy={starting}>
            {standing?.status === "submitted" ? "See your result" : stepIndex > 0 ? "Continue" : startLabel || "Start the survey"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={topRef} className="mx-auto flex w-full max-w-lg scroll-mt-20 flex-col gap-4 text-left" data-testid="survey-section">
      {body}
    </div>
  );
}
