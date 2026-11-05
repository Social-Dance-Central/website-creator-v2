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
 *
 * This file is the composition: it owns the state that must survive opening a
 * session's detail view (chosen schedule, selected day, publish-scores status) and
 * renders one `PanelGroup` per group (`PanelList` reads their title/summary from its
 * direct children), whose bodies live in the sibling `Schedule*Group` files.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays, CalendarPlus, Clock, DoorOpen, Eye, GraduationCap, Images, Palette, Settings2, Shield, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/editor/shared/PanelSection";
import { PanelList } from "@/components/editor/shared/PanelList";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { newPageNodeOverrides, assignToPageNodePatch } from "@/lib/page-nodes";
import { scheduleFromContent } from "@/lib/public/schedule";
import { resolveAppConfig } from "@/lib/public/app-config";
import { readScheduleContent, scheduleSections, starterScheduleContent } from "@/lib/editor/schedule-editing";
import { usePublishScores } from "@/hooks/editor/use-publish-scores";
import { useUIStore } from "@/store/ui-store";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";
import { SessionDetail } from "./SessionDetail";
import { InstagramExport } from "./InstagramExport";
import { SessionsGroupBody } from "./ScheduleSessionsGroup";
import { CategoriesGroupBody, DaysGroupBody, LevelsGroupBody, RoomsGroupBody } from "./ScheduleStructureGroups";
import { TeamsGroupBody } from "./ScheduleTeamsGroup";
import { ArtistsGroupBody } from "./ScheduleArtistsGroup";
import { DisplayGroupBody } from "./ScheduleDisplayGroup";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface SchedulePanelProps {
  page: Page;
  storeApi: EditorStoreApi;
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
    () => scheduleFromContent(sectionContent, { teams: teamsOn, mySchedule: app.mySchedule, language: page.default_language }),
    [sectionContent, teamsOn, app.mySchedule, page.default_language],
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

  const host = (page.sections ?? []).find((s) => s.id === section.hidden_parent_id);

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
        <PanelNote as="div" className="flex items-center gap-2">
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
        </PanelNote>
      )}

      <PanelList scope="schedule" toolbar={false}>
        <PanelGroup id="sessions"
          title={t("Sessions")}
          icon={Clock}
          summary={t("{{count}} sessions", { count: content.sessions.length })}
        >
          <SessionsGroupBody
            content={content}
            sessionContent={sessionContent}
            schedule={schedule}
            dayId={dayId}
            onDayChange={setDayId}
            update={update}
            onEditSession={setEditingSessionId}
          />
        </PanelGroup>

        <PanelGroup id="days"
          title={t("Days")}
          icon={CalendarDays}
          summary={t("{{count}} days", { count: content.days.length })}
        >
          <DaysGroupBody content={content} update={update} />
        </PanelGroup>

        <PanelGroup id="rooms"
          title={t("Rooms")}
          icon={DoorOpen}
          summary={t("{{count}} rooms", { count: content.rooms.length })}
        >
          <RoomsGroupBody content={content} update={update} />
        </PanelGroup>

        <PanelGroup id="categories"
          title={t("Categories")}
          icon={Palette}
          summary={t("{{count}} categories", { count: content.categories.length })}
        >
          <CategoriesGroupBody content={content} update={update} />
        </PanelGroup>

        <PanelGroup id="levels"
          title={t("Levels")}
          icon={GraduationCap}
          summary={content.levels.length > 0 ? t("{{count}} levels", { count: content.levels.length }) : t("Optional")}
        >
          <LevelsGroupBody content={content} update={update} />
        </PanelGroup>

        {teamsOn && (
          <PanelGroup id="teams"
            title={t("Teams")}
            icon={Shield}
            summary={content.teams.length > 0 ? t("{{count}} teams", { count: content.teams.length }) : t("Optional")}
          >
            <TeamsGroupBody content={content} raw={raw} pageId={page.id} update={update} scores={scores} />
          </PanelGroup>
        )}

        <PanelGroup id="artists"
          title={t("Artists")}
          icon={UserRound}
          summary={content.artists.length > 0 ? t("{{count}} artists", { count: content.artists.length }) : t("Optional")}
        >
          <ArtistsGroupBody content={content} pageId={page.id} update={update} />
        </PanelGroup>

        <PanelGroup id="display"
          title={t("Display")}
          icon={Settings2}
          summary={[schedule.showLegend ? t("Legend") : null, schedule.showFilters ? t("Filters") : null, app.mySchedule && schedule.enableBookmarks ? t("Bookmarks") : null]
            .filter(Boolean)
            .join(" · ") || t("Plain")}
        >
          <DisplayGroupBody schedule={schedule} raw={raw} teamsOn={teamsOn} mySchedule={app.mySchedule} update={update} />
        </PanelGroup>

        <PanelGroup id="instagram-export"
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
            language={page.default_language}
          />
        </PanelGroup>
      </PanelList>
    </div>
  );
}
