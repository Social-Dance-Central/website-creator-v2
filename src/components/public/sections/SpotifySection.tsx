import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

interface SpotifySectionProps {
  /** A Spotify share URL, URI, or pasted embed code. */
  url?: string;
  /** Height preset: "compact" | "standard" | "tall". */
  size?: string;
  /** Player shade: "light" (Spotify default, lighter grey) or "dark" (`?theme=0`, near-black). */
  theme?: string;
  /** "none" | "left" | "center" | "right" — caps width and aligns the player. */
  alignment?: string;
}

/** The embeddable Spotify entity kinds, in the share-URL path position. */
const SPOTIFY_TYPES = ["playlist", "album", "track", "artist", "show", "episode"] as const;
type SpotifyType = (typeof SPOTIFY_TYPES)[number];

const TYPE_GROUP = SPOTIFY_TYPES.join("|");
// open.spotify.com/<type>/<id>, tolerating an optional /embed segment, an optional
// /intl-xx locale segment Spotify sometimes injects, and any trailing ?si=…/query.
// Also matches the src="…" inside a pasted <iframe> embed, since it just scans text.
// eslint-disable-next-line security/detect-non-literal-regexp -- built from the hardcoded SPOTIFY_TYPES constant above, not user input
const SPOTIFY_URL_RE = new RegExp(
  `open\\.spotify\\.com/(?:embed/)?(?:intl-[a-z-]+/)?(${TYPE_GROUP})/([A-Za-z0-9]+)`,
  "i",
);
// Spotify URI form: spotify:playlist:37i9dQZF1DXcBWIGoYBM5M
// eslint-disable-next-line security/detect-non-literal-regexp -- built from the hardcoded SPOTIFY_TYPES constant above, not user input
const SPOTIFY_URI_RE = new RegExp(`spotify:(${TYPE_GROUP}):([A-Za-z0-9]+)`, "i");

interface ParsedSpotify {
  type: SpotifyType;
  id: string;
}

/**
 * Pull the entity type + id out of whatever the user pasted — a share link, a
 * `spotify:` URI, an already-`/embed/` URL, or a full `<iframe>` embed snippet.
 * Returns null when nothing recognizable is found so the caller can show a hint.
 */
export function parseSpotify(input: string): ParsedSpotify | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const uri = SPOTIFY_URI_RE.exec(trimmed);
  if (uri?.[1] && uri[2]) {
    return { type: uri[1].toLowerCase() as SpotifyType, id: uri[2] };
  }

  const url = SPOTIFY_URL_RE.exec(trimmed);
  if (url?.[1] && url[2]) {
    return { type: url[1].toLowerCase() as SpotifyType, id: url[2] };
  }

  return null;
}

/**
 * Spotify's own, prehosted embed player URL — the user never sees it.
 *
 * Spotify retired its true light (white) embed theme; what remains are two dark
 * shades (measured live 2026-11-19):
 *   - default (no param)  → header ~rgb(83,83,83),  list ~rgb(51,51,51)  (lighter)
 *   - `?theme=0`          → header ~rgb(31,31,31),  list ~rgb(18,18,18)  (darker)
 * So "light" is the Spotify default and "dark" adds `theme=0`. There is no green
 * or white player — the surrounding card background is how a site frames it
 * on-brand.
 */
function buildEmbedSrc({ type, id }: ParsedSpotify, theme?: string): string {
  const base = `https://open.spotify.com/embed/${type}/${id}`;
  return theme === "dark" ? `${base}?theme=0` : base;
}

/** Fixed pixel heights per preset; a playlist/album looks best at "tall". */
function embedHeight(size: string | undefined): number {
  switch (size) {
    case "compact":
      return 152;
    case "tall":
      return 500;
    default:
      return 352;
  }
}

export default function SpotifySection({
  url = "",
  size = "standard",
  theme = "light",
  alignment = "none",
}: SpotifySectionProps) {
  const lang = usePublicLanguageCode();

  if (!url.trim()) {
    return <p className="text-muted-foreground">{t("chromeSpotifyMissing", lang)}</p>;
  }

  const parsed = parseSpotify(url);
  if (!parsed) {
    return <p className="text-muted-foreground">{t("chromeSpotifyInvalid", lang)}</p>;
  }

  const height = embedHeight(size);
  // The embed is responsive and fills its container; these cap/align it when the
  // card is full-bleed, mirroring the TicketTailor/HTML-block alignment contract.
  const alignmentClass =
    alignment === "left"
      ? "max-w-2xl mr-auto"
      : alignment === "right"
        ? "max-w-2xl ml-auto"
        : alignment === "center"
          ? "max-w-2xl mx-auto"
          : "";

  return (
    <div className={`w-full ${alignmentClass}`.trim()}>
      <iframe
        src={buildEmbedSrc(parsed, theme)}
        className="w-full rounded-xl"
        style={{ border: 0 }}
        height={height}
        width="100%"
        loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        title={t("chromeSpotify", lang)}
      />
    </div>
  );
}
