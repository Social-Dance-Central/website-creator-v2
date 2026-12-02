/**
 * @file PollEditor.tsx
 * @description Editor for the app-only "points pool" quiz section (formerly the poll). Sets
 * the question and the named options. Each option carries the POINTS a correct answer earns
 * (0 for a wrong option) and optional per-team bonuses (e.g. Eledancers earn 2). A single
 * correct answer is just the right option worth points and the rest 0. Only an option's own
 * points make it correct (festival schema 42): a team's positive amount replaces the points
 * for that team, and 0 or empty means the normal points. Each pool and option
 * carries a STABLE slug id (`poll_id` / option `id`) — the key stored in the festival backend
 * (poll_votes / pool_options) — so renaming a label never moves answers already given. Ids
 * are derived from the text the first time it is entered and then frozen; a fallback random
 * id is assigned on blur so every option is answerable. The weights are published to the
 * festival backend on Publish, where the server enforces them (and keeps them off the app, so
 * the quiz never reveals its answer). Answering needs the Accounts plugin and a linked pass.
 */
import { useEffect } from "react";
import { Vote, X } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { freshBackendId, randomId, uniqueSlugId } from "@/lib/editor/section-backend-ids";
import { Textarea } from "@/components/ui/textarea";

interface TeamBonus {
  team: string;
  points: number;
}

interface PollOption {
  id: string;
  label: string;
  points: number;
  team_bonuses: TeamBonus[];
  /** Vote questions: the team that can't vote for this option ("" = anyone can). */
  team: string;
}

interface PollEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  /** `poll_id`s of the page's other points-pool sections. */
  backendIdsInUse?: readonly string[];
}

const NO_IDS: readonly string[] = [];

function clampPoints(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? Math.min(1000, Math.max(0, Math.round(n))) : 0;
}

function readTeamBonuses(raw: unknown): TeamBonus[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((b) => {
    const r = (typeof b === "object" && b !== null ? b : {}) as Record<string, unknown>;
    return [{ team: typeof r.team === "string" ? r.team : "", points: clampPoints(r.points) }];
  });
}

export default function PollEditor({ content, onContentChange, backendIdsInUse = NO_IDS }: PollEditorProps) {
  const question = typeof content.question === "string" ? content.question : "";
  const title = typeof content.title === "string" ? content.title : "";
  const pollId = typeof content.poll_id === "string" ? content.poll_id : "";
  const answerType: "choice" | "text" | "vote" =
    content.answer_type === "text" || content.answer_type === "vote" ? content.answer_type : "choice";
  const textPoints = content.text_points === undefined ? (answerType === "vote" ? 0 : 1) : clampPoints(content.text_points);
  const placeholder = typeof content.placeholder === "string" ? content.placeholder : "";
  const explanation = typeof content.explanation === "string" ? content.explanation : "";
  const options: PollOption[] = Array.isArray(content.options)
    ? (content.options as unknown[]).map((o) => {
        const r = (typeof o === "object" && o !== null ? o : {}) as Record<string, unknown>;
        return {
          id: typeof r.id === "string" ? r.id : "",
          label: typeof r.label === "string" ? r.label : "",
          points: clampPoints(r.points),
          team_bonuses: readTeamBonuses(r.team_bonuses),
          team: typeof r.team === "string" ? r.team : "",
        };
      })
    : [];

  // Every pool needs a stable id so answers can be stored against it — one no other pool on
  // the page uses, or both would sync to the same backend question on Publish.
  useEffect(() => {
    if (!pollId) onContentChange({ poll_id: question ? uniqueSlugId(question, backendIdsInUse, "poll") : randomId("poll") });
  }, [pollId, question, onContentChange, backendIdsInUse]);
  // A page saved before copies got their own id can still hold two pools with one id; Publish
  // refuses to sync them until one of them gets a new id here.
  const sharesId = pollId.trim() !== "" && backendIdsInUse.includes(pollId.trim());

  const saveOptions = (updated: PollOption[]) => { onContentChange({ options: updated }); };

  const addOption = () => { saveOptions([...options, { id: "", label: "", points: 0, team_bonuses: [], team: "" }]); };
  const removeOption = (index: number) => { saveOptions(options.filter((_, i) => i !== index)); };
  const patchOption = (index: number, patch: Partial<PollOption>) => {
    saveOptions(options.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  };
  // On blur, freeze a stable id derived from the label (or a random fallback).
  const ensureId = (index: number) => {
    const option = options[index];
    if (!option || option.id) return;
    const taken = options.map((o) => o.id).filter(Boolean);
    patchOption(index, { id: uniqueSlugId(option.label, taken, "opt") });
  };
  const reorder = (from: number, to: number) => {
    const next = options.slice();
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    saveOptions(next);
  };

  const setBonuses = (index: number, bonuses: TeamBonus[]) => { patchOption(index, { team_bonuses: bonuses }); };

  return (
    <div className="space-y-3">
      {sharesId && (
        <PanelCallout tone="danger" lead="Another question on this page uses the same id">
          <p>
            On Publish both would save to one question in the festival app, so Publish skips the
            points pool until each question has its own id. Answers already given stay with the
            other question.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => { onContentChange({ poll_id: freshBackendId(pollId, backendIdsInUse, "poll") }); }}
          >
            Give this question its own id
          </Button>
        </PanelCallout>
      )}
      <FieldRow label="Heading (optional)">
        <Input
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder="Mascot quiz"
        />
      </FieldRow>
      <FieldRow label="Question" help="Shown above the options.">
        <Input
          value={question}
          onChange={(e) => { onContentChange({ question: e.target.value }); }}
          placeholder="When did Annika and Lisa meet?"
        />
      </FieldRow>
      <FieldRow label="Answer type">
        <ChromeSegmented
          ariaLabel="Answer type"
          value={answerType}
          onChange={(v) => { onContentChange({ answer_type: v }); }}
          options={[
            { value: "choice", label: "Quiz" },
            { value: "vote", label: "Vote" },
            { value: "text", label: "Free text" },
          ]}
        />
      </FieldRow>
      {answerType !== "choice" && (
        <FieldRow
          label={answerType === "vote" ? "Points for voting" : "Points for answering"}
          help={answerType === "vote"
            ? "Earned once per attendee, even if they change their vote (0 = no points). Vote counts show in /manage → Stats."
            : "Every attendee who sends an answer earns these points, once. Answers reach /manage → Stats anonymously."}
        >
          <Input
            type="number"
            min={0}
            max={1000}
            className="w-24"
            value={String(textPoints)}
            onChange={(e) => { onContentChange({ text_points: clampPoints(e.target.value) }); }}
          />
        </FieldRow>
      )}
      {answerType === "text" ? (
        <>
          <FieldRow label="Placeholder (optional)">
            <Input
              value={placeholder}
              onChange={(e) => { onContentChange({ placeholder: e.target.value }); }}
              placeholder="Your answer"
            />
          </FieldRow>
        </>
      ) : (
      <ChromeItemList
        items={options}
        getKey={(o, i) => (o.id || `new-${String(i)}`)}
        onReorder={reorder}
        onAdd={addOption}
        addLabel="Add option"
        emptyLabel="No options yet."
        renderItem={(option, index) => ({
          icon: <Vote />,
          label: answerType === "vote"
            ? `${option.label || `Option ${String(index + 1)}`}${option.team ? ` · not ${option.team}` : ""}`
            : `${option.label || `Option ${String(index + 1)}`} · ${String(option.points)} pts`,
          onDelete: () => { removeOption(index); },
          name: (
            <span className="text-[13px] font-semibold text-chrome-ink">
              {`Option ${String(index + 1)}`}
            </span>
          ),
          control: answerType === "vote" ? (
            <div className="flex items-center gap-2">
              <Input
                className="flex-1"
                value={option.label}
                onChange={(e) => { patchOption(index, { label: e.target.value }); }}
                onBlur={() => { ensureId(index); }}
                placeholder="Mischief"
              />
              <Input
                className="w-36"
                value={option.team}
                onChange={(e) => { patchOption(index, { team: e.target.value }); }}
                placeholder="Team (can't vote)"
                aria-label={`Team that can't vote for option ${String(index + 1)}`}
                title="Members of this team can't vote for this option (their own team's entry)"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Input
                  className="flex-1"
                  value={option.label}
                  onChange={(e) => { patchOption(index, { label: e.target.value }); }}
                  onBlur={() => { ensureId(index); }}
                  placeholder="2020"
                />
                <Input
                  type="number"
                  min={0}
                  max={1000}
                  className="w-20"
                  value={String(option.points)}
                  onChange={(e) => { patchOption(index, { points: clampPoints(e.target.value) }); }}
                  aria-label={`Points for option ${String(index + 1)}`}
                  title="Points a correct answer earns (0 = wrong option)"
                />
              </div>
              {option.team_bonuses.map((bonus, bi) => (
                <div key={bi} className="flex items-center gap-2 pl-3">
                  <Input
                    className="flex-1"
                    value={bonus.team}
                    onChange={(e) => {
                      setBonuses(index, option.team_bonuses.map((b, i) => (i === bi ? { ...b, team: e.target.value } : b)));
                    }}
                    placeholder="Team (e.g. Eledancers)"
                  />
                  <Input
                    type="number"
                    min={0}
                    max={1000}
                    className="w-20"
                    value={String(bonus.points)}
                    onChange={(e) => {
                      setBonuses(index, option.team_bonuses.map((b, i) => (i === bi ? { ...b, points: clampPoints(e.target.value) } : b)));
                    }}
                    aria-label={`Bonus points for team ${String(bi + 1)}`}
                    title="Points members of this team earn for a correct answer (0 = the normal points)"
                  />
                  <button
                    type="button"
                    className="text-chrome-ink/60 hover:text-chrome-ink"
                    aria-label="Remove team bonus"
                    onClick={() => { setBonuses(index, option.team_bonuses.filter((_, i) => i !== bi)); }}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {option.team_bonuses.length > 0 && (
                <PanelNote className="pl-3" data-testid={`poll-team-bonus-note-${String(index)}`}>
                  A team&apos;s amount replaces the points for that team; 0 or empty = the normal points.
                  Only options with points count as correct.
                </PanelNote>
              )}
              <button
                type="button"
                className="self-start pl-3 text-[12px] font-semibold text-chrome-ink/70 hover:text-chrome-ink"
                onClick={() => { setBonuses(index, [...option.team_bonuses, { team: "", points: 0 }]); }}
              >
                + Team bonus
              </button>
            </div>
          ),
        })}
      />
      )}
      <FieldRow
        label="Explanation (optional)"
        help="Shown to the attendee once they have answered, right or wrong. Never shown before."
      >
        <Textarea
          value={explanation}
          rows={2}
          maxLength={1000}
          onChange={(e) => { onContentChange({ explanation: e.target.value }); }}
          placeholder="Boundaries can also be communicated nonverbally."
        />
      </FieldRow>
      <p className="text-[12px] text-chrome-ink/70">
        One try per question. A correct answer (or any free-text answer) adds its points to the
        attendee&apos;s profile — like scanning a workshop. Give the right option its points and leave
        the wrong ones at 0; use a team bonus to pay one team more (e.g. Eledancers 2). The app never
        shows the points or the explanation before answering. Points go live on Publish (sign in to
        the festival under Notifications first).
      </p>
    </div>
  );
}
