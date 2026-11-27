/**
 * @file PollEditor.tsx
 * @description Editor for the app-only "poll" section. Sets the question and the named
 * options attendees vote on. Each poll and option carries a STABLE slug id
 * (`poll_id` / option `id`) — the key stored in the festival backend (poll_votes) — so
 * renaming a label never moves votes already cast. Ids are derived from the text the
 * first time it is entered and then frozen; a fallback random id is assigned on blur so
 * every option is vote-able. Voting itself needs the Accounts plugin (see PollSection).
 */
import { useEffect } from "react";
import { Vote } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { Input } from "@/components/ui/input";

interface PollOption {
  id: string;
  label: string;
}

interface PollEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

/** A URL/vote-key-safe slug: lowercase, accents stripped, non-alphanumerics to "-". */
function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function randomId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

/** A slug unique among `taken`; falls back to a random id when the text has no slug. */
function uniqueId(text: string, taken: readonly string[], prefix: string): string {
  const base = slugify(text);
  if (!base) return randomId(prefix);
  if (!taken.includes(base)) return base;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base}-${String(n)}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return randomId(prefix);
}

export default function PollEditor({ content, onContentChange }: PollEditorProps) {
  const question = typeof content.question === "string" ? content.question : "";
  const title = typeof content.title === "string" ? content.title : "";
  const pollId = typeof content.poll_id === "string" ? content.poll_id : "";
  const options: PollOption[] = Array.isArray(content.options)
    ? (content.options as unknown[]).map((o) => {
        const r = (typeof o === "object" && o !== null ? o : {}) as Record<string, unknown>;
        return { id: typeof r.id === "string" ? r.id : "", label: typeof r.label === "string" ? r.label : "" };
      })
    : [];

  // Every poll needs a stable id so votes can be stored against it.
  useEffect(() => {
    if (!pollId) onContentChange({ poll_id: question ? uniqueId(question, [], "poll") : randomId("poll") });
  }, [pollId, question, onContentChange]);

  const saveOptions = (updated: PollOption[]) => { onContentChange({ options: updated }); };

  const addOption = () => { saveOptions([...options, { id: "", label: "" }]); };
  const removeOption = (index: number) => { saveOptions(options.filter((_, i) => i !== index)); };
  const setLabel = (index: number, label: string) => {
    saveOptions(options.map((o, i) => (i === index ? { ...o, label } : o)));
  };
  // On blur, freeze a stable id derived from the label (or a random fallback).
  const ensureId = (index: number) => {
    const option = options[index];
    if (!option || option.id) return;
    const taken = options.map((o) => o.id).filter(Boolean);
    saveOptions(options.map((o, i) => (i === index ? { ...o, id: uniqueId(o.label, taken, "opt") } : o)));
  };
  const reorder = (from: number, to: number) => {
    const next = options.slice();
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    saveOptions(next);
  };

  return (
    <div className="space-y-3">
      <FieldRow label="Heading (optional)">
        <Input
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder="Name the mascot"
        />
      </FieldRow>
      <FieldRow label="Question" help="Shown above the options.">
        <Input
          value={question}
          onChange={(e) => { onContentChange({ question: e.target.value }); }}
          placeholder="Name the Wise One"
        />
      </FieldRow>
      <ChromeItemList
        items={options}
        getKey={(o, i) => (o.id || `new-${String(i)}`)}
        onReorder={reorder}
        onAdd={addOption}
        addLabel="Add option"
        emptyLabel="No options yet."
        renderItem={(option, index) => ({
          icon: <Vote />,
          label: option.label || `Option ${String(index + 1)}`,
          onDelete: () => { removeOption(index); },
          name: (
            <span className="text-[13px] font-semibold text-chrome-ink">
              {`Option ${String(index + 1)}`}
            </span>
          ),
          control: (
            <Input
              value={option.label}
              onChange={(e) => { setLabel(index, e.target.value); }}
              onBlur={() => { ensureId(index); }}
              placeholder="Owly"
            />
          ),
        })}
      />
    </div>
  );
}
