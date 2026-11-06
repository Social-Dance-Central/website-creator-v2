/**
 * @file ShareScheduleDialog.tsx
 * @description My schedule plugin: turns the visitor's bookmarked sessions into
 * an Instagram story image (`schedule-share-image.ts`). The visitor types their
 * name and — when the schedule has teams (Teams & scores on) — picks their team,
 * whose background, colour and emblem style the image (both remembered on the
 * device). Then they create the image and share it through the system share
 * sheet (phones: pick Instagram → Story) or download it. In an installed iOS
 * app (standalone) a download opens the file over the app with no way back, so
 * there the share sheet is the only way out (it offers "Save Image" itself).
 * Opened from the Share button at the top of the Schedule section. Export-safe.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { teamColor } from "@/lib/public/festival-style";
import { cdnImage } from "@/lib/public/image-cdn";
import { cn } from "@/lib/utils";
import { readStorageString, writeStorageString } from "@/lib/storage";
import { slugifyAscii } from "@/lib/slug";
import { Download, Share2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { APP_Z } from "@/components/public/app-layers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PublicSchedule, PublicScheduleSession } from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import { signedInDisplayName } from "@/lib/public/attendee-account-store";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { CanvasError, readCanvasTheme, resolveCssColor } from "@/lib/public/schedule-canvas";
import {
  myScheduleDays,
  renderStoryImage,
  storyTitle,
  type StoryImageSources,
} from "@/lib/public/schedule-share-image";

const NAME_KEY = "schedule-share-name";
const TEAM_KEY = "schedule-share-team";

interface TeamOption {
  id: string;
  label: string;
  color: string | undefined;
}

/**
 * The "Your team" choice: a WAI-ARIA radio group with a roving tabindex (only the
 * checked option is in the tab order; the arrow keys, Home and End move focus and the
 * choice together, wrapping), like the day tabs.
 */
function ShareTeamPicker({ options, selectedId, onSelect, label }: {
  options: readonly TeamOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  label: string;
}) {
  const radios = useRef(new Map<string, HTMLButtonElement>());
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = options.findIndex((o) => o.id === selectedId);
    const win = e.currentTarget.ownerDocument.defaultView;
    const rtl = win?.getComputedStyle(e.currentTarget).direction === "rtl";
    let next: number;
    if (e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = index + 1;
    else if (e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    else return;
    e.preventDefault();
    const target = options[(next + options.length) % options.length];
    if (!target) return;
    onSelect(target.id);
    radios.current.get(target.id)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className="space-y-1.5">
      <span className="block text-sm font-medium" aria-hidden>{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = opt.id === selectedId;
          return (
            <button
              key={opt.id || "none"}
              ref={(el) => {
                if (el) radios.current.set(opt.id, el);
                else radios.current.delete(opt.id);
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => { onSelect(opt.id); }}
              className={cn(
                "flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-semibold transition-colors",
                active ? "bg-foreground/10" : "border-current/20 opacity-80 hover:opacity-100",
              )}
              style={active && opt.color ? { borderColor: opt.color } : undefined}
            >
              {opt.color && <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: opt.color }} aria-hidden />}
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function readStored(key: string): string {
  return readStorageString(key) ?? "";
}

/** Storage unavailable: just not remembered. */
function store(key: string, value: string) {
  writeStorageString(key, value);
}

/** The backdrop is cover-cropped to 1080×1920: a resized variant loads in time on a phone where the original wouldn't. */
const BACKDROP_WIDTH = 1920;

/** Installed (home-screen) iOS app: `<a download>` traps the visitor on the file. */
function isStandaloneIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = (navigator as { standalone?: boolean }).standalone === true
    || (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches);
  return ios && standalone;
}

/** What went wrong, for the error line: a known canvas failure in the visitor's language, else a DOMException name or an Error message. */
function describeError(err: unknown, lang: string): string {
  if (err instanceof CanvasError) return t(err.reason === "canvas" ? "shareErrorCanvas" : "shareErrorEncode", lang);
  if (err instanceof Error) return err.name === "Error" ? err.message : `${err.name}: ${err.message}`;
  return String(err);
}

interface ShareScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The page's themed root: portal target and theme source for the image. */
  container: HTMLElement | undefined;
  schedule: PublicSchedule;
  bookmarked: ReadonlySet<string>;
  /** The colour a session card shows (category / team colour, may be a CSS var). */
  sessionColor: (session: PublicScheduleSession) => string;
  /** Shown above the title on the image when there is no logo (app / festival name). */
  eyebrow: string;
  /** Page logo and hero photo for the image (left out if the media host blocks CORS). */
  images?: StoryImageSources;
  /** The festival backend when the Accounts plugin is on: a signed-in attendee's name prefills "Your name". */
  accountBackend?: AppBackendPublic | null;
}

export default function ShareScheduleDialog({
  open,
  onOpenChange,
  container,
  schedule,
  bookmarked,
  sessionColor,
  eyebrow,
  images,
  accountBackend,
}: ShareScheduleDialogProps) {
  const lang = usePublicLanguageCode();
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState("");
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // Signed in (Accounts plugin) with a name: that name, else the one typed last time.
    setName(signedInDisplayName(accountBackend) || readStored(NAME_KEY));
    setTeamId(readStored(TEAM_KEY));
  }, [open, accountBackend]);

  // A new name or selection invalidates the image; revoke the old preview URL.
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  useEffect(() => { setImage(null); }, [name, teamId, bookmarked]);

  const days = myScheduleDays(schedule, bookmarked);
  // Teams only reach the schedule while Teams & scores is on.
  const team = schedule.teams.find((t) => t.id === teamId);
  const count = days.reduce((n, d) => n + d.sessions.length, 0);

  const create = async () => {
    if (!container) return;
    setBusy(true);
    setError(null);
    store(NAME_KEY, name.trim());
    store(TEAM_KEY, team?.id ?? "");
    const backdrop = team?.background ?? images?.background ?? "";
    try {
      const blob = await renderStoryImage({
        title: storyTitle(name, lang),
        eyebrow,
        lang,
        days,
        schedule,
        colorOf: (s) => resolveCssColor(container, sessionColor(s)),
        theme: readCanvasTheme(container),
        team: team ? { name: team.fullName, color: resolveCssColor(container, teamColor(team)) } : undefined,
      }, container.ownerDocument, {
        ...images,
        background: cdnImage(backdrop, { width: BACKDROP_WIDTH }) || undefined,
        // A variant that is not there yet (job pending, backfill not run) falls back to the original.
        backgroundFallback: backdrop || undefined,
        emblem: team?.emblem,
      });
      const file = new File([blob], `${slugifyAscii(name, "my")}-schedule.png`, { type: "image/png" });
      setImage({ file, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(tf("shareError", lang, { detail: describeError(err, lang) }));
    } finally {
      setBusy(false);
    }
  };

  const canShareFile = image != null && typeof navigator.canShare === "function" && navigator.canShare({ files: [image.file] });
  // Installed iOS app: the share sheet offers "Save Image"; a download would open the file over the app with no way back.
  const canDownload = !(canShareFile && isStandaloneIos());

  const share = async () => {
    if (!image) return;
    try {
      await navigator.share({ files: [image.file], title: storyTitle(name, lang) });
    } catch {
      // Dismissed share sheet (AbortError) or unsupported target: nothing to do.
    }
  };

  const download = () => {
    if (!image) return;
    const a = document.createElement("a");
    a.href = image.url;
    a.download = image.file.name;
    a.click();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        container={container}
        layerClassName={APP_Z.dialog}
        overlayClassName="bg-black/80 supports-backdrop-filter:backdrop-blur-none"
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md gap-4 overflow-y-auto rounded-2xl border border-white/10 bg-card p-6 text-foreground sm:max-w-md"
      >
        <DialogTitle className="text-xl font-bold uppercase" style={{ fontFamily: "var(--font-heading)" }}>
          {t("scheduleShare", lang)}
        </DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          {count === 0
            ? t("shareNone", lang)
            : count === 1 ? t("shareCountOne", lang) : tf("shareCountMany", lang, { count })}
        </DialogDescription>

        <label className="block space-y-1.5 text-sm font-medium">
          <span>{t("shareYourName", lang)}</span>
          <Input
            value={name}
            onChange={(e) => { setName(e.target.value); }}
            placeholder={t("shareOptional", lang)}
            maxLength={40}
            autoComplete="given-name"
          />
        </label>

        {schedule.teams.length > 0 && (
          <ShareTeamPicker
            options={[
              { id: "", label: t("shareNoTeam", lang), color: undefined },
              // Every radio needs a name: the short name, else the full one, else "Team n".
              ...schedule.teams.map((team, i) => ({
                id: team.id,
                label: team.name.trim() || team.fullName.trim() || tf("scheduleTeamN", lang, { n: i + 1 }),
                color: teamColor(team),
              })),
            ]}
            selectedId={team?.id ?? ""}
            onSelect={setTeamId}
            label={t("shareYourTeam", lang)}
          />
        )}

        {image ? (
          <img
            src={image.url}
            alt={tf("sharePreviewAlt", lang, { title: storyTitle(name, lang) })}
            className="mx-auto max-h-[40dvh] w-auto rounded-lg border border-white/10 shadow-lg"
          />
        ) : (
          <Button
            onClick={() => { void create(); }}
            disabled={busy || count === 0}
            className="h-auto w-full rounded-full py-4 font-bold uppercase tracking-wide"
          >
            {busy ? t("shareCreating", lang) : t("shareCreate", lang)}
          </Button>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {image && (
          <div className="flex flex-col gap-2">
            {canShareFile && (
              <Button
                onClick={() => { void share(); }}
                className="h-auto w-full rounded-full py-4 font-bold uppercase tracking-wide"
              >
                <Share2 className="mr-2 h-5 w-5" aria-hidden />
                {t("shareShare", lang)}
              </Button>
            )}
            {canDownload && (
              <Button
                onClick={download}
                variant={canShareFile ? "outline" : "default"}
                className="h-auto w-full rounded-full py-4 font-bold uppercase tracking-wide"
              >
                <Download className="mr-2 h-5 w-5" aria-hidden />
                {t("shareDownload", lang)}
              </Button>
            )}
            <p className="text-center text-xs text-muted-foreground">
              {t(canShareFile ? "shareHintShare" : "shareHintDownload", lang)}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
