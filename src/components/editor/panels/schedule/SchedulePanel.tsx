/**
 * @file SchedulePanel.tsx
 * @description The Schedule tab (app mode): edits the festival schedule stored in
 * the page's Schedule section — days, rooms, categories, levels, sessions and
 * display options (legend, filters, bookmarks). With no schedule yet it offers to create a "Schedule" page holding one.
 * A session opens a detail form (master → detail, like the Blog tab) because a
 * festival has dozens of them. Teams (and the team glow switch) only show while
 * Admin → App mode → Teams & scores is on; stored teams are kept either way.
 * Writes go through `updateSectionContent`, the same
 * collaborative path as the Sections tab's content editors (default language).
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays, CalendarPlus, Clock, DoorOpen, Eye, GraduationCap, Images, Palette, Plus, Radio, Settings2, Shield, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/editor/shared/PanelSection";
import { PanelList } from "@/components/editor/shared/PanelList";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeSlider } from "@/components/editor/shared/ChromeSlider";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { ColorField } from "@/components/editor/shared/ColorField";
import { DateBox } from "@/components/editor/shared/DatePair";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { ObjectRow } from "@/components/editor/shared/ObjectRow";
import { newPageNodeOverrides, assignToPageNodePatch } from "@/lib/page-nodes";
import { ARTIST_SIZE_MAX, ARTIST_SIZE_MIN, scheduleFromContent, sessionsForDay } from "@/lib/public/schedule";
import { resolveAppConfig } from "@/lib/public/app-config";
import {
  newSession,
  nextPaletteColor,
  readScheduleContent,
  removeDayPatch,
  removeLevelPatch,
  removeTeamPatch,
  scheduleSections,
  SCHEDULE_PALETTE,
  sessionRowMeta,
  starterScheduleContent,
} from "@/lib/editor/schedule-editing";
import { usePublishScores } from "@/hooks/editor/use-publish-scores";
import { useUIStore } from "@/store/ui-store";
import type { EditorStoreApi } from "@/store";
import type { Page, ScheduleSession, Section } from "@/types";
import { SessionDetail } from "./SessionDetail";
import { InstagramExport } from "./InstagramExport";

interface SchedulePanelProps {
  page: Page;
  storeApi: EditorStoreApi;
}

function reorder<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}

/** A page slug for the new schedule page that no other page uses. */
function freeSlug(page: Page, base: string): string {
  const taken = new Set((page.sections ?? []).map((s) => s.page_slug).filter(Boolean));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${String(n)}`)) n += 1;
  return `${base}-${String(n)}`;
}

export function createSchedulePage(storeApi: EditorStoreApi, label: string): void {
  const page = storeApi.getState().page;
  if (!page) return;
  const slug = freeSlug(page, "schedule");
  storeApi.getState().addSection(
    "metadata" as Section["type"],
    undefined,
    newPageNodeOverrides("page", { label, slug }),
  );
  const node = (storeApi.getState().page?.sections ?? []).find(
    (s) => s.type === "metadata" && s.page_slug === slug,
  );
  if (!node) return;
  storeApi.getState().addSection("schedule", node.id, {
    ...assignToPageNodePatch(node.id),
    content: { ...starterScheduleContent() },
  });
  useUIStore.getState().setPreviewSlug(slug);
}

export function SchedulePanel({ page, storeApi }: SchedulePanelProps) {
  const { t } = useTranslation("editor");
  const sections = scheduleSections(page);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [dayId, setDayId] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const scores = usePublishScores(page.id);

  const section = sections.find((s) => s.id === chosenId) ?? sections[0];
  const app = resolveAppConfig(page);
  const teamsOn = app.teams;
  // The public model of the edited content, as the app and the poster see it (Teams &
  // scores off → no team data at all), rebuilt only when the content or a switch changes.
  const sectionContent = section?.content;
  const schedule = useMemo(
    () => scheduleFromContent(sectionContent, { teams: teamsOn, mySchedule: app.mySchedule }),
    [sectionContent, teamsOn, app.mySchedule],
  );
  if (!section) {
    return (
      <EmptyState
        icon={CalendarDays}
        title={t("No schedule yet")}
        description={t("Create a Schedule page to manage your festival's days, rooms and sessions here.")}
        action={
          <Button size="sm" onClick={() => { createSchedulePage(storeApi, t("Schedule")); }}>
            <CalendarPlus className="mr-1 h-4 w-4" />
            {t("Create schedule page")}
          </Button>
        }
      />
    );
  }

  const raw = section.content as Record<string, unknown>;
  const content = readScheduleContent(raw);
  // What sessions see of the teams: none while Teams & scores is off.
  const sessionContent = teamsOn ? content : { ...content, teams: [] };
  const update = (patch: Record<string, unknown>) => {
    storeApi.getState().updateSectionContent(section.id, patch);
  };

  const exportBackground = typeof raw.export_background === "string" ? raw.export_background : "";
  const exportLogo = typeof raw.export_logo === "string" ? raw.export_logo : "";
  const exportLayout = typeof raw.export_layout === "object" && raw.export_layout !== null && !Array.isArray(raw.export_layout)
    ? (raw.export_layout as Record<string, unknown>)
    : undefined;
  const editingSession = content.sessions.find((s) => s.id === editingSessionId);
  if (editingSession) {
    return (
      <SessionDetail
        session={editingSession}
        content={sessionContent}
        allRoomsLabel={schedule.allRoomsLabel}
        pageId={page.id}
        onBack={() => { setEditingSessionId(null); }}
        onChange={(patch) => {
          update({ sessions: content.sessions.map((s) => (s.id === editingSession.id ? { ...s, ...patch } : s)) });
        }}
        onDelete={() => {
          update({ sessions: content.sessions.filter((s) => s.id !== editingSession.id) });
          setEditingSessionId(null);
        }}
      />
    );
  }

  const activeDay = content.days.find((d) => d.id === dayId) ?? content.days[0];
  const orderedDaySessions: ScheduleSession[] = activeDay?.id
    ? sessionsForDay(schedule.sessions, activeDay.id).flatMap((s) => {
        const match = content.sessions.find((raw) => raw.id === s.id);
        return match ? [match] : [];
      })
    : [];
  const host = (page.sections ?? []).find((s) => s.id === section.hidden_parent_id);

  const addSession = () => {
    if (!activeDay?.id) return;
    const session = newSession(content, activeDay.id);
    update({ sessions: [...content.sessions, session] });
    setEditingSessionId(session.id ?? null);
  };

  return (
    <div className="flex flex-col gap-3">
      {sections.length > 1 && (
        <ChromeSegmented
          ariaLabel={t("Schedule to edit")}
          value={section.id}
          onChange={(id) => { setChosenId(id); }}
          options={sections.map((s) => ({ value: s.id, label: s.label || t("Schedule") }))}
        />
      )}
      {host?.page_slug && (
        <div className="flex items-center gap-2 text-[11.5px] text-chrome-ink-3">
          <span className="truncate">{t("Shown on page “{{name}}”", { name: host.label })}</span>
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            onClick={() => { useUIStore.getState().setPreviewSlug(host.page_slug ?? null); }}
          >
            <Eye className="mr-1 h-3.5 w-3.5" />
            {t("Preview")}
          </Button>
        </div>
      )}

      <PanelList scope="schedule" toolbar={false}>
        <PanelGroup
          title={t("Sessions")}
          icon={Clock}
          summary={t("{{count}} sessions", { count: content.sessions.length })}
        >
          {content.days.length === 0 ? (
            <p className="text-[12px] text-chrome-ink-3">{t("Add a day first, then its sessions.")}</p>
          ) : (
            <div className="flex flex-col gap-2">
              {content.days.length > 1 && (
                <ChromeSegmented
                  ariaLabel={t("Day")}
                  value={activeDay?.id ?? ""}
                  onChange={(id) => { setDayId(id); }}
                  options={content.days.map((d) => ({ value: d.id ?? "", label: d.label || t("Untitled day") }))}
                />
              )}
              {orderedDaySessions.length === 0 ? (
                <p className="py-2 text-[12px] text-chrome-ink-3">{t("No sessions on this day yet.")}</p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {orderedDaySessions.map((session) => (
                    <ObjectRow
                      key={session.id}
                      icon={Clock}
                      hideGrip
                      title={[session.artists, session.title].filter(Boolean).join(" · ") || t("Untitled session")}
                      meta={sessionRowMeta(session, sessionContent, schedule.allRoomsLabel)}
                      onSelect={() => { setEditingSessionId(session.id ?? null); }}
                    />
                  ))}
                </div>
              )}
              <Button size="sm" variant="secondary" className="self-start" onClick={addSession}>
                <Plus className="mr-1 h-4 w-4" />
                {t("Add session")}
              </Button>
            </div>
          )}
        </PanelGroup>

        <PanelGroup
          title={t("Days")}
          icon={CalendarDays}
          summary={t("{{count}} days", { count: content.days.length })}
        >
          <ChromeItemList
            items={content.days}
            getKey={(d, i) => d.id ?? String(i)}
            onReorder={(from, to) => { update({ days: reorder(content.days, from, to) }); }}
            onAdd={() => { update({ days: [...content.days, { id: crypto.randomUUID(), label: "", date: "" }] }); }}
            addLabel={t("Add day")}
            emptyLabel={t("No days yet")}
            renderItem={(d, index) => ({
              icon: <CalendarDays />,
              label: d.label || t("Day {{n}}", { n: index + 1 }),
              onDelete: () => { update({ ...removeDayPatch(content, d.id ?? "") }); },
              name: (
                <InlineTitleInput
                  value={d.label}
                  onChange={(e) => {
                    update({ days: content.days.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)) });
                  }}
                  placeholder={t("Day name")}
                  aria-label={t("Day {{n}} name", { n: index + 1 })}
                />
              ),
              control: (
                <DateBox
                  label={t("Date")}
                  value={d.date ?? ""}
                  onChange={(date) => {
                    update({ days: content.days.map((x, i) => (i === index ? { ...x, date } : x)) });
                  }}
                />
              ),
            })}
          />
          <p className="mt-2 text-[11.5px] text-chrome-ink-3">
            {t("Deleting a day also deletes its sessions. During the festival the app opens on today's day.")}
          </p>
        </PanelGroup>

        <PanelGroup
          title={t("Rooms")}
          icon={DoorOpen}
          summary={t("{{count}} rooms", { count: content.rooms.length })}
        >
          <ChromeItemList
            items={content.rooms}
            getKey={(r, i) => r.id ?? String(i)}
            onReorder={(from, to) => { update({ rooms: reorder(content.rooms, from, to) }); }}
            onAdd={() => {
              update({ rooms: [...content.rooms, { id: crypto.randomUUID(), name: t("Room {{n}}", { n: content.rooms.length + 1 }) }] });
            }}
            addLabel={t("Add room")}
            emptyLabel={t("No rooms yet")}
            renderItem={(r, index) => ({
              icon: <DoorOpen />,
              label: r.name || t("Room {{n}}", { n: index + 1 }),
              onDelete: () => { update({ rooms: content.rooms.filter((_, i) => i !== index) }); },
              name: (
                <InlineTitleInput
                  value={r.name}
                  onChange={(e) => {
                    update({ rooms: content.rooms.map((x, i) => (i === index ? { ...x, name: e.target.value } : x)) });
                  }}
                  placeholder={t("Room name")}
                  aria-label={t("Room {{n}} name", { n: index + 1 })}
                />
              ),
              control: null,
            })}
          />
          <p className="mt-2 text-[11.5px] text-chrome-ink-3">
            {t("Rooms are the schedule's columns, in this order. Sessions in a deleted room span all rooms.")}
          </p>
        </PanelGroup>

        <PanelGroup
          title={t("Categories")}
          icon={Palette}
          summary={t("{{count}} categories", { count: content.categories.length })}
        >
          <ChromeItemList
            items={content.categories}
            getKey={(c, i) => c.id ?? String(i)}
            onReorder={(from, to) => { update({ categories: reorder(content.categories, from, to) }); }}
            onAdd={() => {
              update({
                categories: [
                  ...content.categories,
                  { id: crypto.randomUUID(), label: "", color: nextPaletteColor(content.categories.map((c) => c.color)) },
                ],
              });
            }}
            addLabel={t("Add category")}
            emptyLabel={t("No categories yet")}
            renderItem={(c, index) => {
              const patch = (p: Record<string, unknown>) => {
                update({ categories: content.categories.map((x, i) => (i === index ? { ...x, ...p } : x)) });
              };
              return {
                icon: <Palette />,
                label: c.label || t("Category {{n}}", { n: index + 1 }),
                onDelete: () => { update({ categories: content.categories.filter((_, i) => i !== index) }); },
                name: (
                  <InlineTitleInput
                    value={c.label}
                    onChange={(e) => { patch({ label: e.target.value }); }}
                    placeholder={t("Category name")}
                    aria-label={t("Category {{n}} name", { n: index + 1 })}
                  />
                ),
                control: (
                  <div className="space-y-2">
                    <ColorField
                      label={t("Card colour")}
                      value={c.color}
                      defaultValue={SCHEDULE_PALETTE[0] ?? "#4F46E5"}
                      onChange={(color) => { patch({ color }); }}
                    />
                    <ChromeSwitchRow
                      label={t("Show in legend")}
                      checked={c.hideInLegend !== true}
                      onChange={(on) => { patch({ hideInLegend: !on }); }}
                    />
                  </div>
                ),
              };
            }}
          />
        </PanelGroup>

        <PanelGroup
          title={t("Levels")}
          icon={GraduationCap}
          summary={content.levels.length > 0 ? t("{{count}} levels", { count: content.levels.length }) : t("Optional")}
        >
          <ChromeItemList
            items={content.levels}
            getKey={(l, i) => l.id ?? String(i)}
            onReorder={(from, to) => { update({ levels: reorder(content.levels, from, to) }); }}
            onAdd={() => {
              update({
                levels: [
                  ...content.levels,
                  { id: crypto.randomUUID(), label: "", color: nextPaletteColor([...content.categories, ...content.levels].map((x) => x.color)) },
                ],
              });
            }}
            addLabel={t("Add level")}
            emptyLabel={t("No levels yet")}
            renderItem={(l, index) => {
              const patch = (p: Record<string, unknown>) => {
                update({ levels: content.levels.map((x, i) => (i === index ? { ...x, ...p } : x)) });
              };
              return {
                icon: <GraduationCap />,
                label: l.label || t("Level {{n}}", { n: index + 1 }),
                onDelete: () => { update({ ...removeLevelPatch(content, l.id ?? "") }); },
                name: (
                  <InlineTitleInput
                    value={l.label}
                    onChange={(e) => { patch({ label: e.target.value }); }}
                    placeholder={t("Level name")}
                    aria-label={t("Level {{n}} name", { n: index + 1 })}
                  />
                ),
                control: (
                  <ColorField
                    label={t("Badge colour")}
                    value={l.color}
                    defaultValue={SCHEDULE_PALETTE[0] ?? "#4F46E5"}
                    onChange={(color) => { patch({ color }); }}
                  />
                ),
              };
            }}
          />
          <p className="mt-2 text-[11.5px] text-chrome-ink-3">
            {t("Optional: Open level, Intermediate, Advanced… A session's level shows as a badge on its card and in the popup, and visitors can filter the schedule by it. Deleting a level keeps its sessions.")}
          </p>
        </PanelGroup>

        {teamsOn && (
        <PanelGroup
          title={t("Teams")}
          icon={Shield}
          summary={content.teams.length > 0 ? t("{{count}} teams", { count: content.teams.length }) : t("Optional")}
        >
          <ChromeItemList
            items={content.teams}
            getKey={(f, i) => f.id ?? String(i)}
            onReorder={(from, to) => { update({ teams: reorder(content.teams, from, to) }); }}
            onAdd={() => {
              update({
                teams: [
                  ...content.teams,
                  { id: crypto.randomUUID(), name: "", color: nextPaletteColor(content.teams.map((x) => x.color)) },
                ],
              });
            }}
            addLabel={t("Add team")}
            emptyLabel={t("No teams yet")}
            renderItem={(f, index) => {
              const patch = (p: Record<string, unknown>) => {
                update({ teams: content.teams.map((x, i) => (i === index ? { ...x, ...p } : x)) });
              };
              return {
                icon: <Shield />,
                label: f.name || t("Team {{n}}", { n: index + 1 }),
                onDelete: () => { update({ ...removeTeamPatch(content, f.id ?? "") }); },
                name: (
                  <InlineTitleInput
                    value={f.name}
                    onChange={(e) => { patch({ name: e.target.value }); }}
                    placeholder={t("Team name")}
                    aria-label={t("Team {{n}} name", { n: index + 1 })}
                  />
                ),
                control: (
                  <div className="space-y-2">
                    <FieldRow label={t("Full name")}>
                      <Input
                        value={f.fullName ?? ""}
                        onChange={(e) => { patch({ fullName: e.target.value }); }}
                        placeholder={t("Optional")}
                      />
                    </FieldRow>
                    <FieldRow label={t("Tagline")}>
                      <Input
                        value={f.tagline ?? ""}
                        onChange={(e) => { patch({ tagline: e.target.value }); }}
                        placeholder={t("Optional")}
                      />
                    </FieldRow>
                    <FieldRow label={t("Points")} help={t("Shown on the scoreboard above the app's home menu.")}>
                      <Input
                        type="number"
                        inputMode="numeric"
                        value={typeof f.points === "number" ? String(f.points) : ""}
                        onChange={(e) => {
                          const n = e.target.valueAsNumber;
                          patch({ points: Number.isFinite(n) ? n : 0 });
                        }}
                        placeholder="0"
                        aria-label={t("Team {{n}} points", { n: index + 1 })}
                      />
                    </FieldRow>
                    <ColorField
                      label={t("Team colour")}
                      value={f.color}
                      defaultValue={SCHEDULE_PALETTE[0] ?? "#4F46E5"}
                      onChange={(color) => { patch({ color }); }}
                    />
                    <ImageUpload
                      label={t("Emblem")}
                      value={f.emblem ?? ""}
                      onChange={(url) => { patch({ emblem: url }); }}
                      pageId={page.id}
                    />
                    <ImageUpload
                      label={t("Logo (wordmark)")}
                      value={f.logo ?? ""}
                      onChange={(url) => { patch({ logo: url }); }}
                      pageId={page.id}
                    />
                    <ImageUpload
                      label={t("Background artwork")}
                      value={f.background ?? ""}
                      onChange={(url) => { patch({ background: url }); }}
                      pageId={page.id}
                    />
                  </div>
                ),
              };
            }}
          />
          <div className="mt-3 space-y-2">
            <ImageUpload
              label={t("Competition logo")}
              value={typeof raw.competition_logo === "string" ? raw.competition_logo : ""}
              onChange={(url) => { update({ competition_logo: url }); }}
              pageId={page.id}
            />
            {typeof raw.competition_logo === "string" && raw.competition_logo !== "" && (
              <FieldRow label={t("Competition logo alt text")} help={t("The logo shows under the scoreboard on the app's home screen. Alt text defaults to the page tagline.")}>
                <Input
                  value={typeof raw.competition_logo_alt === "string" ? raw.competition_logo_alt : ""}
                  onChange={(e) => { update({ competition_logo_alt: e.target.value }); }}
                  placeholder={t("Optional")}
                />
              </FieldRow>
            )}
          </div>
          <p className="mt-2 text-[11.5px] text-chrome-ink-3">
            {t("Optional: teams, houses or crews. Pick a team on a session to show it in the team's colours, and add a Teams section to show team cards. Deleting a team keeps its sessions.")}
          </p>
          {content.teams.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                disabled={scores.state.status === "sending"}
                onClick={() => { void scores.publish(content.teams); }}
              >
                <Radio className="mr-1 h-4 w-4" />
                {scores.state.status === "sending" ? t("Publishing scores…") : t("Publish scores")}
              </Button>
              <p className="text-[11.5px] text-chrome-ink-3" aria-live="polite">
                {scores.state.status === "sent"
                  ? t("Scores sent at {{time}}. Open apps update within a minute.", {
                      time: scores.state.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                    })
                  : t("Sends only the points to the installed app, live, without a full publish. The app must have been published once with Teams & scores on.")}
              </p>
            </div>
          )}
        </PanelGroup>
        )}

        <PanelGroup
          title={t("Artists")}
          icon={UserRound}
          summary={content.artists.length > 0 ? t("{{count}} artists", { count: content.artists.length }) : t("Optional")}
        >
          <ChromeItemList
            items={content.artists}
            getKey={(a, i) => a.id ?? String(i)}
            onReorder={(from, to) => { update({ artists: reorder(content.artists, from, to) }); }}
            onAdd={() => { update({ artists: [...content.artists, { id: crypto.randomUUID(), name: "" }] }); }}
            addLabel={t("Add artist")}
            emptyLabel={t("No artists yet")}
            renderItem={(a, index) => {
              const patch = (p: Record<string, unknown>) => {
                update({ artists: content.artists.map((x, i) => (i === index ? { ...x, ...p } : x)) });
              };
              return {
                icon: <UserRound />,
                label: a.name || t("Artist {{n}}", { n: index + 1 }),
                onDelete: () => { update({ artists: content.artists.filter((_, i) => i !== index) }); },
                name: (
                  <InlineTitleInput
                    value={a.name}
                    onChange={(e) => { patch({ name: e.target.value }); }}
                    placeholder={t("Artist name")}
                    aria-label={t("Artist {{n}} name", { n: index + 1 })}
                  />
                ),
                control: (
                  <div className="space-y-2">
                    <ImageUpload
                      label={t("Photo")}
                      value={a.photo ?? ""}
                      onChange={(url) => { patch({ photo: url }); }}
                      pageId={page.id}
                    />
                    {a.photo && (
                      <ChromeSlider
                        label={t("Photo size")}
                        value={a.size ?? 100}
                        onChange={(v) => { patch({ size: v }); }}
                        min={ARTIST_SIZE_MIN}
                        max={ARTIST_SIZE_MAX}
                        step={5}
                        unit="%"
                        help={t("Relative to the other artists: enlarge a photo with lots of air around the person, shrink a tightly framed one.")}
                      />
                    )}
                    <FieldRow label={t("Also matches")} help={t("Other spellings used in sessions, separated by commas.")}>
                      <Input
                        value={a.aliases ?? ""}
                        onChange={(e) => { patch({ aliases: e.target.value }); }}
                        placeholder={t("Optional")}
                      />
                    </FieldRow>
                  </div>
                ),
              };
            }}
          />
          <p className="mt-2 text-[11.5px] text-chrome-ink-3">
            {t("A photo shows on every session whose artists include this name, cropped to the upper half of the body; the session popup shows it whole. Full-body photos with a transparent background work best; use Photo size to match artists whose photos are framed differently.")}
          </p>
        </PanelGroup>

        <PanelGroup
          title={t("Display")}
          icon={Settings2}
          summary={[schedule.showLegend ? t("Legend") : null, schedule.showFilters ? t("Filters") : null, app.mySchedule && schedule.enableBookmarks ? t("Bookmarks") : null]
            .filter(Boolean)
            .join(" · ") || t("Plain")}
        >
          <div className="space-y-3">
            <FieldRow label={t("All-rooms label")} help={t("Shown as the place of sessions that span every room.")}>
              <Input
                value={typeof raw.all_rooms_label === "string" ? raw.all_rooms_label : ""}
                onChange={(e) => { update({ all_rooms_label: e.target.value }); }}
                placeholder={t("Main Room")}
              />
            </FieldRow>
            <ChromeSwitchRow
              label={t("Category legend")}
              help={t("Pinned to the bottom of the schedule.")}
              checked={schedule.showLegend}
              onChange={(on) => { update({ show_legend: on }); }}
            />
            <ChromeSwitchRow
              label={t("Level and category filters")}
              help={t("Dropdowns under the day tabs that narrow the schedule. Each one appears only when there is something to pick.")}
              checked={schedule.showFilters}
              onChange={(on) => { update({ show_filters: on }); }}
            />
            {teamsOn && (
              <ChromeSwitchRow
                label={t("Team glow effects")}
                help={t("Halos in team colours and a pulsing team emblem.")}
                checked={schedule.teamGlow}
                onChange={(on) => { update({ team_glow: on }); }}
              />
            )}
            {app.mySchedule && (
              <ChromeSwitchRow
                label={t("My schedule bookmarks")}
                help={t("Visitors bookmark sessions (saved on their device only) and can share them as an Instagram story.")}
                checked={schedule.enableBookmarks}
                onChange={(on) => { update({ enable_bookmarks: on }); }}
              />
            )}
          </div>
        </PanelGroup>

        <PanelGroup
          title={t("Instagram export")}
          icon={Images}
          summary={exportBackground ? t("Custom background") : t("Theme background")}
        >
          <InstagramExport
            pageId={page.id}
            pageSlug={page.slug ?? ""}
            schedule={schedule}
            background={exportBackground}
            onBackgroundChange={(url) => { update({ export_background: url }); }}
            exportLogo={exportLogo}
            onLogoChange={(url) => { update({ export_logo: url }); }}
            exportLayout={exportLayout}
            onLayoutChange={(layout) => { update({ export_layout: layout }); }}
            appName={app.name}
            logo={exportLogo || page.logo}
          />
        </PanelGroup>
      </PanelList>
    </div>
  );
}
