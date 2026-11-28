/**
 * @file SessionDetail.tsx
 * @description The Schedule tab's session form (detail view): who, what, when,
 * where and the popup description of one session. Every change is written
 * immediately through `onChange` (collaborative content path), like the other
 * content editors — there is no separate save step.
 */
import { useTranslation } from "react-i18next";
import { ArrowLeft, Clock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ALL_ROOMS } from "@/lib/public/schedule";
import { sessionRowMeta, timeInputValue, type ScheduleContent } from "@/lib/editor/schedule-editing";
import type { ScheduleSession } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

const NO_CATEGORY = "__none__";
const NO_LEVEL = "__none__";
const NO_TEAM = "__none__";

interface SessionDetailProps {
  session: ScheduleSession;
  content: ScheduleContent;
  allRoomsLabel: string;
  pageId: string;
  onBack: () => void;
  onChange: (patch: Partial<ScheduleSession>) => void;
  onDelete: () => void;
}

export function SessionDetail({ session, content, allRoomsLabel, pageId, onBack, onChange, onDelete }: SessionDetailProps) {
  const { t } = useTranslation("editor");
  const roomValue = session.roomId && content.rooms.some((r) => r.id === session.roomId) ? session.roomId : ALL_ROOMS;
  const categoryValue = session.categoryId && content.categories.some((c) => c.id === session.categoryId)
    ? session.categoryId
    : NO_CATEGORY;
  const levelValue = session.levelId && content.levels.some((l) => l.id === session.levelId)
    ? session.levelId
    : NO_LEVEL;
  const teamValue = session.teamId && content.teams.some((f) => f.id === session.teamId)
    ? session.teamId
    : NO_TEAM;

  return (
    <div className="flex flex-col">
      <div className="px-1 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-chrome-sm px-2 py-1 text-[11.5px] font-bold text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("All sessions")}
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg text-chrome-accent">
            <Clock className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-bold text-chrome-ink">
              {session.title.trim() || <span className="font-medium text-chrome-ink-3">{t("Untitled session")}</span>}
            </div>
            <PanelNote as="div" className="truncate">{sessionRowMeta(session, content, allRoomsLabel)}</PanelNote>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3 px-1">
        <FieldRow label={t("Title")}>
          <Input
            value={session.title}
            onChange={(e) => { onChange({ title: e.target.value }); }}
            placeholder={t("Session title")}
            autoFocus={!session.title}
          />
        </FieldRow>
        <ChromeSwitchRow
          label={t("No artist")}
          help={t("The title is the card's heading, with a subtitle under it instead of artist names.")}
          checked={session.noArtist === true}
          onChange={(noArtist) => { onChange({ noArtist }); }}
        />
        {session.noArtist === true ? (
          <FieldRow label={t("Subtitle (optional)")} help={t("Shown under the title on the card and in the popup.")}>
            <Input
              value={session.subtitle ?? ""}
              onChange={(e) => { onChange({ subtitle: e.target.value }); }}
              placeholder={t("Subtitle")}
            />
          </FieldRow>
        ) : (
          <FieldRow label={t("Artists")} help={t("Names as shown on the card.")}>
            <Input
              value={session.artists ?? ""}
              onChange={(e) => { onChange({ artists: e.target.value }); }}
              placeholder={t("Artist names")}
            />
          </FieldRow>
        )}
        <div className="grid grid-cols-2 gap-2">
          <FieldRow label={t("Starts")}>
            <Input type="time" value={timeInputValue(session.start)} onChange={(e) => { onChange({ start: e.target.value }); }} />
          </FieldRow>
          <FieldRow label={t("Ends")}>
            <Input type="time" value={timeInputValue(session.end)} onChange={(e) => { onChange({ end: e.target.value }); }} />
          </FieldRow>
        </div>
        <FieldRow
          label={t("Time text (optional)")}
          help={t("Text shown instead of the time. Times before 06:00 count as after midnight.")}
        >
          <Input
            value={session.timeLabel ?? ""}
            onChange={(e) => { onChange({ timeLabel: e.target.value }); }}
            placeholder={t("Optional")}
          />
        </FieldRow>
        <FieldRow label={t("Room")}>
          <Select value={roomValue} onValueChange={(v) => { onChange({ roomId: v ?? ALL_ROOMS }); }}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue>
                {(value) => content.rooms.find((r) => r.id === value)?.name ?? t("All rooms ({{label}})", { label: allRoomsLabel })}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_ROOMS}>{t("All rooms ({{label}})", { label: allRoomsLabel })}</SelectItem>
              {content.rooms.map((r, i) => (
                <SelectItem key={r.id ?? String(i)} value={r.id ?? ""}>{r.name || t("Room {{n}}", { n: i + 1 })}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
        <FieldRow
          label={t("Points when scanned (optional)")}
          help={t("Blank = the usual class points. 0 = no points, and hidden from the points scanner (a show, talk or tour). Or set an amount, e.g. 4 for the Chore Challenge or 1 for a party.")}
        >
          <Input
            type="number"
            min={0}
            max={1000}
            inputMode="numeric"
            value={session.points === undefined ? "" : String(session.points)}
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (raw === "") { onChange({ points: undefined }); return; }
              const n = Math.trunc(Number(raw));
              if (Number.isFinite(n)) onChange({ points: Math.max(0, Math.min(1000, n)) });
            }}
            placeholder={t("Default")}
          />
        </FieldRow>
        <ChromeSwitchRow
          label={t("Party (two scan points)")}
          help={t("Scored twice per person: on arriving (from the start, for 30 min) and again at the end (from the end time, for 2 hours as the night may run long). Each gives the points above. Needs a start and an end time.")}
          checked={session.party === true}
          onChange={(party) => { onChange(party ? { party: true } : { party: undefined, closePoints: undefined }); }}
        />
        {session.party === true && (
          <FieldRow
            label={t("Closing scan points (optional)")}
            help={t("Blank = the same as the points above. Set a different amount for the closing scan, e.g. 2 when arriving is worth 1.")}
          >
            <Input
              type="number"
              min={1}
              max={1000}
              inputMode="numeric"
              value={session.closePoints === undefined ? "" : String(session.closePoints)}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === "") { onChange({ closePoints: undefined }); return; }
                const n = Math.trunc(Number(raw));
                if (Number.isFinite(n)) onChange({ closePoints: Math.max(1, Math.min(1000, n)) });
              }}
              placeholder={t("Same as above")}
            />
          </FieldRow>
        )}
        <FieldRow label={t("Category")}>
          <Select
            value={categoryValue}
            onValueChange={(v) => { onChange({ categoryId: v && v !== NO_CATEGORY ? v : "" }); }}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue>
                {(value) => {
                  const category = content.categories.find((c) => c.id === value);
                  return category ? (
                    <span className="flex items-center gap-2">
                      <span className="h-3 w-5 rounded-sm" style={{ backgroundColor: category.color }} aria-hidden />
                      {category.label}
                    </span>
                  ) : t("None");
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CATEGORY}>{t("None")}</SelectItem>
              {content.categories.map((c, i) => (
                <SelectItem key={c.id ?? String(i)} value={c.id ?? ""}>
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-5 rounded-sm" style={{ backgroundColor: c.color }} aria-hidden />
                    {c.label || t("Category {{n}}", { n: i + 1 })}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
        {content.levels.length > 0 && (
          <FieldRow label={t("Level (optional)")} help={t("Shown as a badge on the card and used by the Level filter.")}>
            <Select
              value={levelValue}
              onValueChange={(v) => { onChange({ levelId: v && v !== NO_LEVEL ? v : "" }); }}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue>
                  {(value) => {
                    const level = content.levels.find((l) => l.id === value);
                    return level ? (
                      <span className="flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: level.color }} aria-hidden />
                        {level.label}
                      </span>
                    ) : t("None");
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LEVEL}>{t("None")}</SelectItem>
                {content.levels.map((l, i) => (
                  <SelectItem key={l.id ?? String(i)} value={l.id ?? ""}>
                    <span className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: l.color }} aria-hidden />
                      {l.label || t("Level {{n}}", { n: i + 1 })}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldRow>
        )}
        {content.teams.length > 0 && (
          <FieldRow label={t("Team (optional)")} help={t("A team's own session: shown with its colours and listed on its card.")}>
            <Select
              value={teamValue}
              onValueChange={(v) => { onChange({ teamId: v && v !== NO_TEAM ? v : "" }); }}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue>
                  {(value) => content.teams.find((f) => f.id === value)?.name ?? t("None")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_TEAM}>{t("None")}</SelectItem>
                {content.teams.map((f, i) => (
                  <SelectItem key={f.id ?? String(i)} value={f.id ?? ""}>
                    <span className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: f.color }} aria-hidden />
                      {f.name || t("Team {{n}}", { n: i + 1 })}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldRow>
        )}
        <FieldRow label={t("Track (optional)")} help={t("A heading shown above a block of sessions in the same column.")}>
          <Input
            value={session.track ?? ""}
            onChange={(e) => { onChange({ track: e.target.value }); }}
            placeholder={t("Track name")}
          />
        </FieldRow>
        <FieldRow label={t("Place (optional)")} help={t("Overrides the room name, e.g. an off-site meeting point.")}>
          <Input
            value={session.location ?? ""}
            onChange={(e) => { onChange({ location: e.target.value }); }}
            placeholder={t("Place name")}
          />
        </FieldRow>
        <div className="space-y-1">
          <ImageUpload
            label={t("Card background (optional)")}
            value={session.background ?? ""}
            onChange={(url) => { onChange({ background: url }); }}
            pageId={pageId}
          />
          <PanelNote>{t("Artwork shown behind this session's card. Overrides the team's background.")}</PanelNote>
        </div>
        <FieldRow label={t("Description")} help={t("Shown in the session popup.")}>
          <RichTextEditor
            content={session.description ?? ""}
            onChange={(description) => { onChange({ description }); }}
            minHeight="100px"
            pageId={pageId}
            ariaLabel={t("Session description")}
          />
        </FieldRow>
        <Button variant="destructive" size="sm" className="self-start" onClick={onDelete}>
          <Trash2 className="mr-1 h-4 w-4" />
          {t("Delete session")}
        </Button>
      </div>
    </div>
  );
}
