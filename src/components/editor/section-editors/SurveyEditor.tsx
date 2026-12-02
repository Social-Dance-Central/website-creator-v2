/**
 * @file SurveyEditor.tsx
 * @description Editor for the app-only survey section: the introduction, the team points one
 * submission earns (on the survey's own tally, e.g. towards next year), whether it accepts
 * answers, the closing message, and the STEPS — each a titled group of questions shown on one
 * screen. Pick a step to edit its questions: single / multiple choice (options one per line,
 * an optional "Other" text field and maximum), 1–5 rating, rating matrix (rows one per line),
 * 0–10 NPS or free text; ratings and matrices may offer N/A, and any question can show only
 * when an earlier choice question has certain answers.
 *
 * Every survey, step, question, option and row carries a STABLE id (the key the answers are
 * stored and exported under), derived from its text the first time and then frozen, so
 * rewording keeps old answers in the same CSV column. Option / row ids are kept BY POSITION:
 * once answers come in, add new lines at the end. Settings go live on Publish (signed in to
 * the festival under Notifications), via src/lib/editor/survey-sync.ts.
 */
import { useEffect, useState } from "react";
import { ClipboardList, ListChecks } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { freshBackendId, randomId, uniqueSlugId } from "@/lib/editor/section-backend-ids";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface SurveyEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  /** `survey_id`s of the page's other survey sections. */
  backendIdsInUse?: readonly string[];
}

type Raw = Record<string, unknown>;

const TYPE_LABELS: Record<string, string> = {
  single: "Single choice",
  multiple: "Multiple choice",
  rating: "Rating 1–5",
  matrix: "Rating matrix",
  nps: "NPS 0–10",
  text: "Long text",
};

const SCALE_OPTIONS: { value: string; label: string }[] = [
  { value: "satisfaction", label: "Very dissatisfied → Very satisfied" },
  { value: "agreement", label: "Strongly disagree → Strongly agree" },
  { value: "quality", label: "Very poor → Excellent" },
  { value: "ease", label: "Very difficult → Very easy" },
  { value: "extent", label: "Not at all → To a great extent" },
  { value: "likelihood", label: "Very unlikely → Very likely" },
];

const NO_CONDITION = "__always";

const NO_IDS: readonly string[] = [];

/** A slug of at most 48 characters unique among `taken`; a random id when the text has no slug. */
function uniqueId(text: string, taken: readonly string[], prefix: string): string {
  return uniqueSlugId(text, taken, prefix, 48);
}

function asRecords(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter((v): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v)) : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function clampPoints(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? Math.min(1000, Math.max(0, Math.round(n))) : 1;
}

/** Lines → `{id, label}` entries, keeping each existing id at its position. */
function linesToChoices(text: string, previous: readonly Raw[], prefix: string, otherLast: boolean): Raw[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const taken: string[] = [];
  return lines.map((label, i) => {
    const prior = previous[i];
    const priorId = prior ? str(prior.id) : "";
    const id = priorId && !taken.includes(priorId) ? priorId : uniqueId(label, [...taken, ...previous.map((p) => str(p.id))], prefix);
    taken.push(id);
    return { id, label, ...(otherLast && i === lines.length - 1 ? { other: true } : {}) };
  });
}

function choicesToLines(choices: readonly Raw[]): string {
  return choices.map((c) => str(c.label) || str(c.id)).join("\n");
}

/** A textarea edited as lines, committed on blur (so ids are assigned once per edit). */
function LinesField({ label, help, value, placeholder, onCommit }: {
  label: string;
  help?: string;
  value: string;
  placeholder?: string;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return (
    <FieldRow label={label} help={help}>
      <Textarea
        value={draft}
        rows={Math.min(8, Math.max(3, draft.split("\n").length))}
        placeholder={placeholder}
        onChange={(e) => { setDraft(e.target.value); }}
        onBlur={() => { if (draft !== value) onCommit(draft); }}
      />
    </FieldRow>
  );
}

function QuestionFields({ question, earlier, allIds, onPatch }: {
  question: Raw;
  /** Choice questions before this one (conditions may only look back). */
  earlier: Raw[];
  allIds: string[];
  onPatch: (patch: Raw) => void;
}) {
  const type = str(question.type) || "single";
  const options = asRecords(question.options);
  const items = asRecords(question.items);
  const otherLast = options.length > 0 && options[options.length - 1]?.other === true;
  const showIf = typeof question.show_if === "object" && question.show_if !== null ? (question.show_if as Raw) : null;
  const condQuestionId = showIf ? str(showIf.question) : "";
  const condAnyOf = showIf && Array.isArray(showIf.any_of) ? showIf.any_of.filter((v): v is string => typeof v === "string") : [];
  const condQuestion = earlier.find((q) => str(q.id) === condQuestionId);
  const isChoice = type === "single" || type === "multiple";

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={str(question.label)}
        onChange={(e) => { onPatch({ label: e.target.value }); }}
        onBlur={() => {
          if (!str(question.id)) onPatch({ id: uniqueId(str(question.label), allIds, "q") });
        }}
        placeholder="How would you rate your overall experience?"
        aria-label="Question"
      />
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <Select value={type} onValueChange={(v) => { onPatch({ type: v }); }}>
            <SelectTrigger aria-label="Question type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="flex items-center gap-1.5 text-[13px] text-chrome-ink">
          <input type="checkbox" checked={question.required === true} onChange={(e) => { onPatch({ required: e.target.checked }); }} />
          Required
        </label>
      </div>
      {isChoice && (
        <>
          <LinesField
            label="Options (one per line)"
            value={choicesToLines(options)}
            placeholder={"Yes\nNo"}
            onCommit={(text) => { onPatch({ options: linesToChoices(text, options, "opt", otherLast) }); }}
          />
          <label className="flex items-center gap-1.5 text-[13px] text-chrome-ink">
            <input
              type="checkbox"
              checked={otherLast}
              onChange={(e) => {
                onPatch({ options: options.map((o, i) => {
                  const rest = Object.fromEntries(Object.entries(o).filter(([k]) => k !== "other"));
                  return e.target.checked && i === options.length - 1 ? { ...rest, other: true } : rest;
                }) });
              }}
            />
            The last option opens a text field (&ldquo;Other&rdquo;)
          </label>
        </>
      )}
      {type === "multiple" && (
        <FieldRow label="Most choices allowed (blank = no limit)">
          <Input
            type="number"
            min={1}
            className="w-24"
            value={typeof question.max === "number" ? String(question.max) : ""}
            onChange={(e) => {
              const n = Number(e.target.value);
              onPatch({ max: e.target.value === "" || !Number.isFinite(n) || n < 1 ? undefined : Math.round(n) });
            }}
          />
        </FieldRow>
      )}
      {type === "matrix" && (
        <LinesField
          label="Rows to rate (one per line)"
          value={choicesToLines(items)}
          placeholder={"Quality of teaching\nArtist line-up"}
          onCommit={(text) => { onPatch({ items: linesToChoices(text, items, "item", false) }); }}
        />
      )}
      {(type === "rating" || type === "matrix") && (
        <>
          <FieldRow label="Scale labels">
            <Select value={str(question.scale) || "satisfaction"} onValueChange={(v) => { onPatch({ scale: v }); }}>
              <SelectTrigger aria-label="Scale labels"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SCALE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </FieldRow>
          <label className="flex items-center gap-1.5 text-[13px] text-chrome-ink">
            <input type="checkbox" checked={question.allow_na === true} onChange={(e) => { onPatch({ allow_na: e.target.checked }); }} />
            Offer N/A (left out of averages)
          </label>
        </>
      )}
      {earlier.length > 0 && (
        <FieldRow label="Show this question">
          <Select
            value={condQuestion ? condQuestionId : NO_CONDITION}
            onValueChange={(v) => { onPatch({ show_if: v === NO_CONDITION ? undefined : { question: v, any_of: [] } }); }}
          >
            <SelectTrigger aria-label="Show this question"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CONDITION}>Always</SelectItem>
              {earlier.map((q) => (
                <SelectItem key={str(q.id)} value={str(q.id)}>{`Only if: ${str(q.label) || str(q.id)}`}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
      )}
      {condQuestion && (
        <div className="flex flex-col gap-1 pl-2">
          <span className="text-[12px] text-chrome-ink/70">…is answered with any of:</span>
          {asRecords(condQuestion.options).map((o) => {
            const id = str(o.id);
            return (
              <label key={id} className="flex items-center gap-1.5 text-[13px] text-chrome-ink">
                <input
                  type="checkbox"
                  checked={condAnyOf.includes(id)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...condAnyOf, id] : condAnyOf.filter((x) => x !== id);
                    onPatch({ show_if: { question: condQuestionId, any_of: next } });
                  }}
                />
                {str(o.label) || id}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SurveyEditor({ content, onContentChange, backendIdsInUse = NO_IDS }: SurveyEditorProps) {
  const surveyId = str(content.survey_id);
  const title = str(content.title);
  const steps = asRecords(content.steps);
  const [selected, setSelected] = useState(0);
  const stepIndex = Math.min(selected, Math.max(0, steps.length - 1));
  const step = steps[stepIndex];
  const questions = step ? asRecords(step.questions) : [];
  const allQuestionIds = steps.flatMap((s) => asRecords(s.questions).map((q) => str(q.id))).filter(Boolean);

  // Every survey needs a stable id so submissions can be stored against it — one no other
  // survey on the page uses, or both would sync to the same backend survey on Publish.
  useEffect(() => {
    if (!surveyId) onContentChange({ survey_id: title ? uniqueId(title, backendIdsInUse, "survey") : randomId("survey") });
  }, [surveyId, title, onContentChange, backendIdsInUse]);
  // A page saved before copies got their own id can still hold two surveys with one id;
  // Publish refuses to sync them until one of them gets a new id here.
  const sharesId = surveyId.trim() !== "" && backendIdsInUse.includes(surveyId.trim());

  const saveSteps = (next: Raw[]) => { onContentChange({ steps: next }); };
  const patchStep = (index: number, patch: Raw) => { saveSteps(steps.map((s, i) => (i === index ? { ...s, ...patch } : s))); };
  const saveQuestions = (next: Raw[]) => { patchStep(stepIndex, { questions: next }); };
  const patchQuestion = (index: number, patch: Raw) => {
    saveQuestions(questions.map((q, i) => {
      if (i !== index) return q;
      // A patch value of undefined removes that key (e.g. clearing a condition).
      return Object.fromEntries(Object.entries({ ...q, ...patch }).filter(([, v]) => v !== undefined));
    }));
  };
  const reorder = <T,>(list: T[], from: number, to: number): T[] => {
    const next = list.slice();
    const [moved] = next.splice(from, 1);
    if (moved !== undefined) next.splice(to, 0, moved);
    return next;
  };

  // Choice questions that come before question `qIndex` of the current step.
  const earlierChoices = (qIndex: number): Raw[] => {
    const before = [
      ...steps.slice(0, stepIndex).flatMap((s) => asRecords(s.questions)),
      ...questions.slice(0, qIndex),
    ];
    return before.filter((q) => (str(q.type) === "single" || str(q.type) === "multiple") && str(q.id));
  };

  return (
    <div className="space-y-3">
      {sharesId && (
        <PanelCallout tone="danger" lead="Another survey on this page uses the same id">
          <p>
            On Publish both would save to one survey in the festival app, so Publish skips the
            surveys until each one has its own id. Answers already given stay with the other
            survey.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => { onContentChange({ survey_id: freshBackendId(surveyId, backendIdsInUse, "survey") }); }}
          >
            Give this survey its own id
          </Button>
        </PanelCallout>
      )}
      <FieldRow label="Introduction heading">
        <Input value={title} onChange={(e) => { onContentChange({ title: e.target.value }); }} placeholder="Help us shape the next chapter!" />
      </FieldRow>
      <FieldRow label="Introduction" help="A blank line starts a new paragraph.">
        <Textarea value={str(content.intro)} rows={4} onChange={(e) => { onContentChange({ intro: e.target.value }); }} />
      </FieldRow>
      <FieldRow label="Team points per submission" help="Shown to everyone after submitting. Counted once for each signed-in attendee with a linked pass, on the survey's own team tally (not the live scoreboard). Totals in /manage → Stats.">
        <Input
          type="number"
          min={0}
          max={1000}
          className="w-24"
          value={String(content.points === undefined ? 1 : clampPoints(content.points))}
          onChange={(e) => { onContentChange({ points: clampPoints(e.target.value) }); }}
        />
      </FieldRow>
      <ChromeSwitchRow
        label="Accepting answers"
        checked={content.open !== false}
        onChange={(on) => { onContentChange({ open: on }); }}
        help="Switch off and publish to close the survey."
      />
      <FieldRow label="Reward message" help="Shown after submitting. {points} and {team} are filled in.">
        <Input
          value={str(content.reward_note)}
          onChange={(e) => { onContentChange({ reward_note: e.target.value }); }}
          placeholder="+{points} point for {team}, counted towards 2027!"
        />
      </FieldRow>
      <FieldRow label="Closing heading">
        <Input value={str(content.closing_title)} onChange={(e) => { onContentChange({ closing_title: e.target.value }); }} placeholder="Thank you!" />
      </FieldRow>
      <FieldRow label="Closing message">
        <Textarea value={str(content.closing)} rows={4} onChange={(e) => { onContentChange({ closing: e.target.value }); }} />
      </FieldRow>

      <FieldRow label="Steps" help="Each step is one screen. Pick one to edit its questions.">
        <ChromeItemList
          items={steps}
          getKey={(s, i) => str(s.id) || `new-${String(i)}`}
          onReorder={(from, to) => { saveSteps(reorder(steps, from, to)); setSelected(to); }}
          onAdd={() => { saveSteps([...steps, { id: randomId("step"), title: "", questions: [] }]); setSelected(steps.length); }}
          addLabel="Add step"
          emptyLabel="No steps yet."
          renderItem={(s, index) => ({
            icon: <ClipboardList />,
            label: str(s.title) || `Step ${String(index + 1)}`,
            onDelete: () => { saveSteps(steps.filter((_, i) => i !== index)); },
            name: (
              <button
                type="button"
                className={`text-left text-[13px] font-semibold ${index === stepIndex ? "text-chrome-accent" : "text-chrome-ink"}`}
                onClick={() => { setSelected(index); }}
              >
                {`${String(index + 1)}. ${str(s.title) || "Untitled step"} · ${String(asRecords(s.questions).length)} questions`}
              </button>
            ),
            control: (
              <Input
                value={str(s.title)}
                onChange={(e) => { patchStep(index, { title: e.target.value }); }}
                onFocus={() => { setSelected(index); }}
                placeholder="About you"
                aria-label={`Title of step ${String(index + 1)}`}
              />
            ),
          })}
        />
      </FieldRow>

      {step && (
        <>
          <FieldRow label={`Step ${String(stepIndex + 1)} introduction (optional)`}>
            <Textarea value={str(step.intro)} rows={2} onChange={(e) => { patchStep(stepIndex, { intro: e.target.value }); }} />
          </FieldRow>
          <FieldRow label={`Questions of step ${String(stepIndex + 1)}`}>
            <ChromeItemList
              items={questions}
              getKey={(q, i) => str(q.id) || `new-${String(i)}`}
              onReorder={(from, to) => { saveQuestions(reorder(questions, from, to)); }}
              onAdd={() => { saveQuestions([...questions, { id: "", type: "single", label: "", required: true, options: [] }]); }}
              addLabel="Add question"
              emptyLabel="No questions yet."
              renderItem={(q, index) => ({
                icon: <ListChecks />,
                label: str(q.label) || `Question ${String(index + 1)}`,
                onDelete: () => { saveQuestions(questions.filter((_, i) => i !== index)); },
                name: (
                  <span className="text-[13px] font-semibold text-chrome-ink">
                    {`Q${String(index + 1)} · ${TYPE_LABELS[str(q.type)] ?? "Single choice"}${q.required === true ? " · required" : ""}`}
                  </span>
                ),
                control: (
                  <QuestionFields
                    question={q}
                    earlier={earlierChoices(index)}
                    allIds={allQuestionIds}
                    onPatch={(patch) => { patchQuestion(index, patch); }}
                  />
                ),
              })}
            />
          </FieldRow>
        </>
      )}

      <PanelNote>
        Answers are stored without names: /manage → Stats shows the team totals, averages (N/A
        left out), NPS and a CSV download. Anyone can answer without signing in; the closing
        message always shows the house point, but it is only counted for a signed-in attendee
        with a linked pass, the first time.
        Changes go live on Publish (sign in to the festival under Notifications first). Once
        answers come in, add new options and rows at the end so earlier answers keep their place.
      </PanelNote>
    </div>
  );
}
