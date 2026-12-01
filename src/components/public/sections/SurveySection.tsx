/**
 * @file SurveySection.tsx
 * @description The app-only "survey" section: an introduction, then one step (section) of
 * questions at a time with Previous / Next / Submit and a progress bar, then a closing
 * message. Question kinds, conditions and validation come from `@/lib/public/survey`: every
 * visible required question (and every item of a required matrix; N/A counts) must be
 * answered before moving on, hidden questions are never required nor sent, and the answers
 * are kept on the device while answering, so a reload or a step back loses nothing.
 *
 * Submitting needs a SIGNED-IN attendee account with a LINKED pass (Accounts plugin); the
 * backend (`submit_survey`, festival schema 39) stores the answers WITHOUT the author and
 * gives the attendee's team the survey's points, once, on the survey's own tally (not the
 * live scoreboard). The attendee's standing (`survey_status`) is checked when they start, so
 * someone who already answered or has no pass is told before they spend ten minutes on it.
 *
 * In the editor preview the survey is fully navigable and "submits" without sending
 * anything, so the organizer can walk through it. With Accounts off it shows the
 * introduction only. Export-safe (src/components/public).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { sharedAttendeeApi, type SurveyStatus } from "@/lib/public/attendee-api";
import { sharedAccountApi } from "@/lib/public/attendee-account";
import { useAttendeeAccount } from "@/hooks/public/use-attendee-account";
import { APP_ITEM_TITLE_CLASS, APP_ITEM_TITLE_STYLE } from "@/lib/public/festival-style";
import { AccountSheet } from "@/components/public/account/AccountSheet";
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";
import {
  MAX_TEXT_ANSWER,
  OTHER_SUFFIX,
  SURVEY_NA,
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

const DEFAULT_REWARD = "+{points} for {team}!";

function fillReward(template: string, points: number, team: string | null): string {
  return template.replace(/\{points\}/g, String(points)).replace(/\{team\}/g, team ?? "your team");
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

function QuestionField({ question, answers, onAnswer, error }: {
  question: SurveyQuestion;
  answers: SurveyAnswers;
  onAnswer: (key: string, value: SurveyAnswers[string] | undefined) => void;
  error: boolean;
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
          {otherPicked && (
            <input
              type="text"
              className={TEXT_BOX}
              style={{ borderColor: BORDER }}
              maxLength={MAX_TEXT_ANSWER}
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
          maxLength={MAX_TEXT_ANSWER}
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

function submitErrorText(err: unknown): string {
  const code = err instanceof Error ? err.message : "";
  if (code.includes("no_pass")) return "Link your festival pass to send the survey — open your profile to connect it.";
  if (code.includes("survey_closed")) return "This survey is closed.";
  if (code.includes("bad_answers")) return "Please answer at least one question.";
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
  backend,
  accountsEnabled,
  isPreview = false,
}: SurveySectionProps) {
  const live = !isPreview && accountsEnabled && backend !== null && Boolean(surveyId);
  const attendee = useMemo(() => (backend && live ? sharedAttendeeApi(backend) : null), [live, backend]);
  const accountApi = useMemo(() => (backend && live ? sharedAccountApi(backend) : null), [live, backend]);
  const account = useAttendeeAccount(accountApi);
  const definition = useMemo<SurveyDefinition>(() => readSurveyDefinition({ steps: rawSteps }), [rawSteps]);
  const steps = definition.steps;

  const [phase, setPhase] = useState<Phase>("intro");
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<SurveyAnswers>({});
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [standing, setStanding] = useState<SurveyStatus | null>(null);
  const [result, setResult] = useState<{ team: string | null; points: number; already: boolean } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // What to do once the attendee has signed in from the sheet.
  const pendingRef = useRef<"start" | "submit" | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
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

  // The signed-in attendee's standing with this survey.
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
    if (!account) { setStanding(null); return; }
    void loadStanding();
  }, [account, loadStanding]);

  const scrollTop = () => { scrollToElement(topRef.current, "start"); };

  const begin = useCallback(async () => {
    setError(null);
    const s = live ? await loadStanding() : null;
    if (s?.status === "submitted") {
      setResult({ team: s.team, points: s.points, already: true });
      setPhase("done");
      return;
    }
    if (s?.status === "closed" || s?.status === "no_pass") return; // the intro explains
    setPhase("steps");
    scrollTop();
  }, [live, loadStanding]);

  const send = useCallback(async () => {
    setError(null);
    if (!live || !attendee || !surveyId) {
      // Editor preview: walk through to the closing message without sending.
      setResult({ team: null, points, already: false });
      setPhase("done");
      scrollTop();
      return;
    }
    setBusy(true);
    try {
      const r = await attendee.submitSurvey(surveyId, submittableAnswers(latest.current.definition, latest.current.answers));
      saveDraft(surveyId, null);
      setResult({ team: r.team, points: r.points, already: r.status === "already" });
      setStanding({ status: "submitted", team: r.team, points: r.points });
      setPhase("done");
      scrollTop();
    } catch (err) {
      setError(submitErrorText(err));
    } finally {
      setBusy(false);
    }
  }, [live, attendee, surveyId, points]);

  // Back from the sign-in sheet: carry on with what the attendee was doing.
  useEffect(() => {
    if (!account) return;
    setSheetOpen(false);
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending === "start") void begin();
    if (pending === "submit") void send();
  }, [account, begin, send]);

  const onStart = () => {
    if (live && !account) {
      pendingRef.current = "start";
      setSheetOpen(true);
      return;
    }
    void begin();
  };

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
      if (live && !account) {
        pendingRef.current = "submit";
        setSheetOpen(true);
        return;
      }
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

  const sheet = sheetOpen && accountApi ? (
    <AccountSheet
      api={accountApi}
      account={account}
      linkToken={null}
      initialError={null}
      teams={[]}
      onClose={() => { pendingRef.current = null; setSheetOpen(false); }}
    />
  ) : null;

  let body: ReactNode;
  if (phase === "done") {
    // The preview shows the message with "your team" in place of the team's name.
    const reward = result && result.points > 0 && (result.team || !live)
      ? fillReward(rewardNote || DEFAULT_REWARD, result.points, result.team)
      : null;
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
    if (!isPreview && !accountsEnabled) note = "The survey opens when the Accounts feature is on.";
    else if (standing?.status === "closed") note = "This survey is closed. Thank you!";
    else if (standing?.status === "no_pass") note = "Link your festival pass to take part — open your profile to connect it.";
    else if (standing?.status === "submitted") note = "You already sent this survey — thank you!";
    else if (live && !account) note = "Sign in with your email to start.";
    const blocked = (!isPreview && !accountsEnabled) || standing?.status === "closed" || standing?.status === "no_pass";
    body = (
      <div className="flex w-full flex-col gap-4" data-testid="survey-intro">
        {title && <h3 className={APP_ITEM_TITLE_CLASS} style={APP_ITEM_TITLE_STYLE}>{title}</h3>}
        <Paragraphs text={intro} />
        {note && <p className="text-base opacity-70">{note}</p>}
        {steps.length > 0 && !blocked && (
          <button type="button" className={`${PRIMARY_BUTTON} self-start`} style={ACCENT} onClick={onStart}>
            {standing?.status === "submitted" ? "See your result" : stepIndex > 0 ? "Continue" : startLabel || "Start the survey"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={topRef} className="mx-auto flex w-full max-w-lg scroll-mt-20 flex-col gap-4 text-left" data-testid="survey-section">
      {body}
      {sheet}
    </div>
  );
}
