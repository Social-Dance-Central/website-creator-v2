/**
 * @file ScheduleTeamsGroup.tsx
 * @description Body of the Schedule tab's Teams group (shown only while Admin → App
 * mode → Teams & scores is on): the team list (names, points, colour, emblem, logo,
 * background artwork), a pointer to the Highlight section (the spot under the
 * points), and the live "Publish
 * scores" button. With a valid festival app backend the points go to the festival
 * project with the organizer's session (usePublishScores), so while signed out the
 * button is replaced by the same email-code sign-in as the Notifications tab
 * (FestivalSignIn). The publish state is owned by `SchedulePanel` (so the "sent at"
 * note survives opening a session's detail view). Signed in to a project at schema 24,
 * each team also gets its private WhatsApp group link (useTeamGroups): saved in the
 * festival project only, never in the page, so each attendee sees just their own team's.
 * Editor-only.
 */
import { useEffect, useState } from "react";
import { Radio, Shield } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { ColorField } from "@/components/editor/shared/ColorField";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { nextPaletteColor, removeTeamPatch, SCHEDULE_PALETTE, type ScheduleContent } from "@/lib/editor/schedule-editing";
import type { usePublishScores } from "@/hooks/editor/use-publish-scores";
import { useScheduleList, type ScheduleUpdate } from "./use-schedule-list";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { LIVE_SCORE_POINTS_MAX } from "@/lib/public/organizer-api";
import { teamPointsValue } from "@/lib/public/schedule";
import { useTeamGroups, type TeamGroups } from "@/hooks/editor/use-team-groups";
import { organizerErrorMessage } from "@/lib/editor/organizer-errors";
import { FestivalSignIn } from "../notifications/FestivalSignIn";

/** A team's private WhatsApp group: kept in the festival project, saved with its own button. */
function TeamGroupField({ team, index, groups }: { team: { id?: string; name: string; fullName?: string }; index: number; groups: TeamGroups }) {
  const { t } = useTranslation("editor");
  const id = team.id ?? "";
  const saved = groups.links[id] ?? "";
  const [url, setUrl] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setUrl(saved);
  }, [saved]);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const names = [...new Set([team.name, team.fullName ?? ""].map((n) => n.trim()).filter(Boolean))];
      await groups.save({ id, names }, url);
    } catch (err) {
      setError(organizerErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FieldRow
      label={t("Private WhatsApp group")}
      help={t("Only this team's members see it, under their points in the app. Saved straight to the festival project.")}
      error={error || undefined}
      htmlFor={`team-group-${id}`}
    >
      <div className="flex gap-2">
        <Input
          id={`team-group-${id}`}
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => { setUrl(e.target.value); }}
          placeholder="https://chat.whatsapp.com/…"
          aria-label={t("Team {{n}} WhatsApp group", { n: index + 1 })}
        />
        <Button size="sm" variant="outline" disabled={busy || !id || url.trim() === saved} onClick={() => { void save(); }}>
          {busy ? t("Saving…") : t("Save")}
        </Button>
      </div>
    </FieldRow>
  );
}

interface TeamsGroupBodyProps {
  content: ScheduleContent;
  /** The schedule section's raw content bag (the older competition logo field). */
  raw: Record<string, unknown>;
  pageId: string;
  update: ScheduleUpdate;
  scores: ReturnType<typeof usePublishScores>;
}

export function TeamsGroupBody({ content, raw, pageId, update, scores }: TeamsGroupBodyProps) {
  const { t } = useTranslation("editor");
  const list = useScheduleList(content.teams, "teams", update);
  const groups = useTeamGroups(scores.api, scores.session);
  return (
    <>
      <ChromeItemList
        items={content.teams}
        getKey={(f, i) => f.id ?? String(i)}
        onReorder={list.reorder}
        onAdd={() => {
          list.add({ id: crypto.randomUUID(), name: "", color: nextPaletteColor(content.teams.map((x) => x.color)) });
        }}
        addLabel={t("Add team")}
        emptyLabel={t("No teams yet")}
        renderItem={(f, index) => {
          const patch = (p: Record<string, unknown>) => { list.patchAt(index, p); };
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
                    min={-LIVE_SCORE_POINTS_MAX}
                    max={LIVE_SCORE_POINTS_MAX}
                    value={f.points === undefined ? "" : String(teamPointsValue(f.points))}
                    onChange={(e) => {
                      const n = e.target.valueAsNumber;
                      patch({ points: Number.isFinite(n) ? n : 0 });
                    }}
                    placeholder="0"
                    aria-label={t("Team {{n}} points", { n: index + 1 })}
                  />
                </FieldRow>
                {groups.status === "ready" && f.id && <TeamGroupField team={f} index={index} groups={groups} />}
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
                  pageId={pageId}
                />
                <ImageUpload
                  label={t("Logo (wordmark)")}
                  value={f.logo ?? ""}
                  onChange={(url) => { patch({ logo: url }); }}
                  pageId={pageId}
                />
                <ImageUpload
                  label={t("Background artwork")}
                  value={f.background ?? ""}
                  onChange={(url) => { patch({ background: url }); }}
                  pageId={pageId}
                />
              </div>
            ),
          };
        }}
      />
      <PanelNote className="mt-3">
        {typeof raw.competition_logo === "string" && raw.competition_logo !== ""
          ? t("The logo under the points now lives in a Highlight section. Add one in the Sections tab: it starts with this logo.")
          : t("To show a logo or a button under the points, add a Highlight section in the Sections tab.")}
      </PanelNote>
      <PanelNote className="mt-2">
        {t("Optional: teams, houses or crews. Pick a team on a session to show it in the team's colours, and add a Teams section to show team cards. Deleting a team keeps its sessions.")}
      </PanelNote>
      {content.teams.length > 0 && groups.status === "outdated" && (
        <PanelNote className="mt-2">
          {t("To give each team a private WhatsApp group, run the latest setup SQL in the festival project (Admin → App backend).")}
        </PanelNote>
      )}
      {content.teams.length > 0 && scores.needsSignIn && scores.api && (
        <div className="mt-3 space-y-1.5" data-scores-sign-in>
          <FestivalSignIn
            api={scores.api}
            intro={t("Live scores and each team's private WhatsApp group go to the festival's own project. Sign in with an organizer email: we email you a one-time code.")}
          />
        </div>
      )}
      {content.teams.length > 0 && !scores.needsSignIn && (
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
          <PanelNote aria-live="polite">
            {scores.state.status === "sent"
              ? t("Scores sent at {{time}}. Open apps update within a minute.", {
                  time: scores.state.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                })
              : scores.destination === "backend"
                ? t("Sends only the points to the festival's project, signed in as {{email}}, and a copy to the media CDN for apps published before the project was connected; the installed app shows them live, without a full publish. The app must have been published once with Teams & scores on.", { email: scores.session?.email ?? "" })
                : t("Sends only the points to the installed app, live, without a full publish. The app must have been published once with Teams & scores on.")}
          </PanelNote>
        </div>
      )}
    </>
  );
}
